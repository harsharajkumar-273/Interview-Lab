import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Reference solution - thread-safe comment and reply service (Java).
 *
 * <p>Design notes worth saying out loud:
 * <ul>
 *   <li>threads are one level deep: a reply knows its parent, a parent only keeps
 *       "my replies", so listing is a single pass;</li>
 *   <li>ids are the creation number as a decimal string, allocated from one
 *       counter under the same monitor as the post lists, so two concurrent adds
 *       can never share an id and an id is never reused;</li>
 *   <li>pagination is positional ("everything created after this id"), which is
 *       what makes it survive inserts and deletes mid-walk;</li>
 *   <li>delete is a soft delete with one rule: a thread survives exactly as long
 *       as it still has something to read;</li>
 *   <li>mutations of shared state happen inside {@code synchronized} methods;
 *       validation happens before any mutation, so a rejected call leaves nothing
 *       behind.</li>
 * </ul>
 */
public final class CommentService {

    public static final int MAX_BODY_LENGTH = 500;
    public static final int MAX_PAGE_SIZE = 100;

    private static final class Reply {
        final long cid;
        final String authorId;
        final String body;
        boolean removed = false;

        Reply(long cid, String authorId, String body) {
            this.cid = cid;
            this.authorId = authorId;
            this.body = body;
        }
    }

    private static final class Comment {
        final long cid;
        final String authorId;
        String body;
        boolean deleted = false;
        boolean removed = false;
        final List<Reply> replies = new ArrayList<>();

        Comment(long cid, String authorId, String body) {
            this.cid = cid;
            this.authorId = authorId;
            this.body = body;
        }
    }

    private static final class Post {
        final List<Comment> items = new ArrayList<>();       // listing == creation order
        final Map<Long, Comment> topLevel = new HashMap<>();
    }

    /** Where a comment id lives, so delete_comment(id) can find it. */
    private record Entry(Post post, Comment parent, Object node) {}

    private final Map<String, Post> posts = new HashMap<>();
    private final Map<Long, Entry> index = new HashMap<>();
    private final Set<Long> ids = new HashSet<>();
    private long nextId = 0;
    private long adds = 0;
    private long deletes = 0;
    private long lists = 0;

    // -------------------------------------------------------------------- write
    public synchronized Map<String, Object> addComment(Object rawPostId, Object rawAuthorId, Object rawBody,
                                                       Object rawParentId) {
        String postKey = requireText(rawPostId, "add_comment.postId must be a non-empty string");
        String authorKey = requireText(rawAuthorId, "add_comment.authorId must be a non-empty string");
        String text = requireBody(rawBody);

        Comment parent = null;
        if (rawParentId != null) {
            String parentKey = requireText(rawParentId, "add_comment.parentId must be a comment id");
            Post parentPost = posts.get(postKey);
            if (parentPost != null) {
                try {
                    parent = parentPost.topLevel.get(parseId(parentKey, "parentId must be a comment id"));
                } catch (IllegalArgumentException ignored) {
                    parent = null;
                }
            }
            // The parent must exist on this post, be top level, and still be listed.
            if (parent == null || parent.removed) {
                throw new IllegalArgumentException(
                        "add_comment.parentId does not name a comment on post " + postKey + ": " + parentKey);
            }
        }

        nextId += 1;
        long cid = nextId;
        ids.add(cid);
        adds += 1;

        Post post = posts.get(postKey);
        if (post == null) {
            post = new Post();
            posts.put(postKey, post);
        }

        if (parent == null) {
            Comment comment = new Comment(cid, authorKey, text);
            post.items.add(comment);
            post.topLevel.put(cid, comment);
            index.put(cid, new Entry(post, null, comment));
        } else {
            Reply reply = new Reply(cid, authorKey, text);
            parent.replies.add(reply);
            index.put(cid, new Entry(post, parent, reply));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("commentId", String.valueOf(cid));
        return out;
    }

    public synchronized Map<String, Object> deleteComment(Object rawCommentId) {
        String raw = requireText(rawCommentId, "delete_comment.commentId must be a comment id");
        Entry entry = index.get(parseId(raw, "delete_comment.commentId must be a comment id"));
        if (entry == null) throw new IllegalArgumentException("delete_comment.commentId is unknown: " + raw);
        deletes += 1;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", Boolean.TRUE);

        if (entry.node() instanceof Comment comment) {
            if (comment.deleted) return out;  // idempotent
            comment.deleted = true;
            comment.body = "";
            // A thread survives only while it still has something to read.
            if (comment.replies.isEmpty()) comment.removed = true;
            return out;
        }

        Reply reply = (Reply) entry.node();
        if (reply.removed) return out;  // idempotent
        reply.removed = true;
        Comment parent = entry.parent();
        if (parent != null) {
            parent.replies.removeIf(candidate -> candidate == reply);
            if (parent.deleted && parent.replies.isEmpty()) parent.removed = true;
        }
        return out;
    }

    // --------------------------------------------------------------------- read
    public synchronized Map<String, Object> listComments(Object rawPostId, Object rawLimit, Object rawCursor) {
        String postKey = requireText(rawPostId, "list_comments.postId must be a non-empty string");
        int pageSize = requireLimit(rawLimit);
        long after = rawCursor == null ? 0L : requireCursor(rawCursor);

        lists += 1;
        Post post = posts.get(postKey);
        if (post == null) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("items", new ArrayList<>());
            empty.put("nextCursor", null);
            return empty;
        }

        List<Comment> remaining = new ArrayList<>();
        for (Comment item : post.items) {
            if (!item.removed && item.cid > after) remaining.add(item);
        }
        List<Object> items = new ArrayList<>();
        int take = Math.min(pageSize, remaining.size());
        for (int i = 0; i < take; i++) items.add(render(remaining.get(i)));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("nextCursor", remaining.size() > pageSize ? String.valueOf(remaining.get(pageSize - 1).cid) : null);
        return out;
    }

    // -------------------------------------------------------------- introspection
    public synchronized Map<String, Object> state(String postId) {
        Post post = postId == null ? null : posts.get(postId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("postId", postId);
        if (post == null) {
            out.put("comments", 0L);
            out.put("topLevel", 0L);
            out.put("replies", 0L);
            out.put("deleted", 0L);
            out.put("visible", 0L);
            return out;
        }

        long liveTopLevel = 0;
        long liveReplies = 0;
        long tombstones = 0;
        for (Comment item : post.items) {
            if (item.removed) continue;
            if (item.deleted) tombstones += 1;
            else liveTopLevel += 1;
            for (Reply reply : item.replies) {
                if (!reply.removed) liveReplies += 1;
            }
        }
        out.put("comments", liveTopLevel + liveReplies);
        out.put("topLevel", liveTopLevel);
        out.put("replies", liveReplies);
        out.put("deleted", tombstones);
        out.put("visible", liveTopLevel + tombstones);
        return out;
    }

    public synchronized Map<String, Object> audit() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("adds", adds);
        out.put("deletes", deletes);
        out.put("lists", lists);
        out.put("distinctIds", (long) ids.size());
        return out;
    }

    // ------------------------------------------------------------------ helpers
    private static Map<String, Object> render(Comment item) {
        List<Object> replies = new ArrayList<>();
        for (Reply reply : item.replies) {
            if (reply.removed) continue;
            Map<String, Object> rendered = new LinkedHashMap<>();
            rendered.put("commentId", String.valueOf(reply.cid));
            rendered.put("authorId", reply.authorId);
            rendered.put("body", reply.body);
            replies.add(rendered);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("commentId", String.valueOf(item.cid));
        out.put("authorId", item.authorId);
        out.put("body", item.body);
        out.put("deleted", item.deleted);
        out.put("replies", replies);
        return out;
    }

    private static String requireText(Object value, String message) {
        if (!(value instanceof String text) || text.trim().isEmpty()) throw new IllegalArgumentException(message);
        return text;
    }

    private static String requireBody(Object value) {
        if (!(value instanceof String text)) {
            throw new IllegalArgumentException("add_comment.body must be a string of at most " + MAX_BODY_LENGTH
                    + " characters");
        }
        String trimmed = text.trim();
        if (trimmed.isEmpty() || trimmed.length() > MAX_BODY_LENGTH) {
            throw new IllegalArgumentException("add_comment.body must be between 1 and " + MAX_BODY_LENGTH
                    + " characters after trimming");
        }
        return trimmed;
    }

    private static int requireLimit(Object value) {
        if (!(value instanceof Number number)) {
            throw new IllegalArgumentException("list_comments.limit must be an integer between 1 and " + MAX_PAGE_SIZE);
        }
        double asDouble = number.doubleValue();
        if (asDouble != Math.rint(asDouble) || asDouble < 1 || asDouble > MAX_PAGE_SIZE) {
            throw new IllegalArgumentException("list_comments.limit must be an integer between 1 and " + MAX_PAGE_SIZE);
        }
        return (int) asDouble;
    }

    private static long requireCursor(Object value) {
        long position = parseId(value, "list_comments.cursor must be a commentId returned by a previous page");
        if (position < 1) {
            throw new IllegalArgumentException("list_comments.cursor must be a commentId returned by a previous page");
        }
        return position;
    }

    private static long parseId(Object value, String message) {
        if (!(value instanceof String text)) throw new IllegalArgumentException(message);
        String trimmed = text.trim();
        if (trimmed.isEmpty() || !trimmed.chars().allMatch(Character::isDigit) || trimmed.length() > 18) {
            throw new IllegalArgumentException(message);
        }
        return Long.parseLong(trimmed);
    }
}
