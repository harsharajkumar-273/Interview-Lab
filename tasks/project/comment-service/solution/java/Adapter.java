/** Harness entry point: translate ops to the service, nothing else. */
public final class Adapter {

    private static CommentService service = new CommentService();

    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                service = new CommentService();
                return Json.obj("ok", Boolean.TRUE);

            case "add_comment":
                return service.addComment(args.raw("postId"), args.raw("authorId"), args.raw("body"),
                        args.raw("parentId"));

            case "list_comments":
                return service.listComments(args.raw("postId"), args.raw("limit"), args.raw("cursor"));

            case "delete_comment":
                return service.deleteComment(args.raw("commentId"));

            case "_state":
                return service.state(args.has("postId") ? args.str("postId") : null);

            case "_audit":
                return service.audit();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
