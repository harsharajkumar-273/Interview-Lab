import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reference solution - collision-safe deduplication pipeline (Java).
 *
 * <p>The hash is a bucket index, never an identity: {@code buckets} maps a hash to the
 * blobs that share it and each candidate is compared byte-for-byte before it is merged.
 * {@code canonicalId} is a sequence number for the same reason - deriving it from the
 * hash would reintroduce exactly the bug the byte comparison prevents.
 *
 * <p>One monitor covers the whole ingest path, because the bucket insert, the id insert
 * and the counters are all read-modify-write operations.
 */
public final class DedupPipeline {

    private static final int MAX_ID_LEN = 64;
    private static final int MAX_CONTENT_BYTES = 256;

    private static final class Blob {
        final String content;
        final String digest;
        final String canonicalId;

        Blob(String content, String digest, String canonicalId) {
            this.content = content;
            this.digest = digest;
            this.canonicalId = canonicalId;
        }
    }

    private String strategy = "strong";
    private final List<Blob> blobs = new ArrayList<>();
    private final Map<String, List<Blob>> buckets = new HashMap<>();
    private final Map<String, Blob> ids = new HashMap<>();
    private long uniqueBytes = 0;
    private long totalIngested = 0;
    private long collisions = 0;
    private long rejections = 0;

    // ------------------------------------------------------------------- hashing
    public synchronized Map<String, Object> setHash(Object rawStrategy) {
        if (!(rawStrategy instanceof String name) || !(name.equals("strong") || name.equals("weak"))) {
            throw new IllegalArgumentException("strategy must be \"strong\" or \"weak\", got " + rawStrategy);
        }
        if (!blobs.isEmpty()) {
            throw new IllegalStateException("cannot change hash strategy while blobs are stored; reset state first");
        }
        strategy = name;
        return Json.obj("strategy", name);
    }

    private String hash(byte[] raw) {
        if (strategy.equals("weak")) {
            // Deliberately terrible: every content of the same byte length collides.
            return Long.toString(raw.length);
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw);
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest) hex.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
            return hex.toString();
        } catch (NoSuchAlgorithmException err) {
            throw new IllegalStateException("SHA-256 unavailable", err);
        }
    }

    // -------------------------------------------------------------------- writes
    public synchronized Map<String, Object> ingest(Object rawId, Object rawContent) {
        String id = validateId(rawId);
        String content = validateContent(rawContent);

        Blob known = ids.get(id);
        if (known != null && !known.content.equals(content)) {
            rejections += 1;
            throw new IllegalArgumentException("id \"" + id + "\" is already bound to different content");
        }

        byte[] raw = content.getBytes(StandardCharsets.UTF_8);
        String digest = hash(raw);
        List<Blob> bucket = buckets.get(digest);
        Blob blob = null;
        if (bucket != null) {
            for (Blob candidate : bucket) {
                if (candidate.content.equals(content)) {
                    blob = candidate;
                    break;
                }
            }
            if (blob == null && !bucket.isEmpty()) {
                // The hash matched an existing bucket but no byte comparison did.
                collisions += 1;
            }
        }
        if (blob == null) {
            blob = new Blob(content, digest, "blob-" + (blobs.size() + 1));
            blobs.add(blob);
            if (bucket == null) {
                bucket = new ArrayList<>();
                buckets.put(digest, bucket);
            }
            bucket.add(blob);
            uniqueBytes += raw.length;
        }

        boolean stored = known == null;
        if (stored) ids.put(id, blob);
        totalIngested += 1;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("stored", stored);
        out.put("hash", digest);
        out.put("canonicalId", blob.canonicalId);
        return out;
    }

    public synchronized Map<String, Object> ingestBatch(List<Object> items) {
        if (items == null) throw new IllegalArgumentException("items must be an array of {id, content} objects");
        long accepted = 0;
        List<Object> rejectedIndexes = new ArrayList<>();
        for (int index = 0; index < items.size(); index++) {
            Object item = items.get(index);
            if (!(item instanceof Map<?, ?>)) {
                rejections += 1;
                rejectedIndexes.add((long) index);
                continue;
            }
            Json.J fields = new Json.J(item);
            try {
                ingest(fields.raw("id"), fields.raw("content"));
                accepted += 1;
            } catch (RuntimeException err) {
                rejectedIndexes.add((long) index);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("accepted", accepted);
        out.put("rejected", (long) rejectedIndexes.size());
        out.put("rejectedIndexes", rejectedIndexes);
        return out;
    }

    // --------------------------------------------------------------------- reads
    public synchronized Map<String, Object> lookup(Object rawId) {
        Blob blob = rawId instanceof String id ? ids.get(id) : null;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("content", blob == null ? null : blob.content);
        out.put("canonicalId", blob == null ? null : blob.canonicalId);
        return out;
    }

    public synchronized Map<String, Object> stats() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("uniqueBlobs", (long) blobs.size());
        out.put("uniqueBytes", uniqueBytes);
        out.put("totalIngested", totalIngested);
        out.put("dedupRatio", totalIngested == 0 ? 0.0 : (double) (totalIngested - blobs.size()) / (double) totalIngested);
        return out;
    }

    public synchronized Map<String, Object> audit() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("uniqueBlobs", (long) blobs.size());
        out.put("ids", (long) ids.size());
        out.put("collisions", collisions);
        out.put("rejections", rejections);
        return out;
    }

    // ------------------------------------------------------------------- helpers
    private String validateId(Object rawId) {
        if (!(rawId instanceof String id) || id.isEmpty() || id.length() > MAX_ID_LEN) {
            rejections += 1;
            throw new IllegalArgumentException("id must be a non-empty string of at most " + MAX_ID_LEN + " chars, got " + rawId);
        }
        for (int index = 0; index < id.length(); index++) {
            char c = id.charAt(index);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-';
            if (!ok) {
                rejections += 1;
                throw new IllegalArgumentException("id \"" + id + "\" must use only [A-Za-z0-9_-]");
            }
        }
        return id;
    }

    private String validateContent(Object rawContent) {
        if (!(rawContent instanceof String content)) {
            rejections += 1;
            throw new IllegalArgumentException("content must be a string, got " + rawContent);
        }
        int size = content.getBytes(StandardCharsets.UTF_8).length;
        if (size > MAX_CONTENT_BYTES) {
            rejections += 1;
            throw new IllegalArgumentException("content must be at most " + MAX_CONTENT_BYTES + " UTF-8 bytes, got " + size);
        }
        return content;
    }
}
