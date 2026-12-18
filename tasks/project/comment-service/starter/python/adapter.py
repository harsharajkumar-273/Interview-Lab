"""Harness entry point. Keep this thin: it only translates ops to the service."""
from comment_service import CommentService

_service = CommentService()


def dispatch(op, args):
    global _service

    if op == "_reset":
        _service = CommentService()
        return {"ok": True}

    if op == "add_comment":
        return _service.add_comment(
            args.get("postId"),
            args.get("authorId"),
            args.get("body"),
            args.get("parentId"),
        )

    if op == "list_comments":
        return _service.list_comments(args.get("postId"), args.get("limit"), args.get("cursor"))

    if op == "delete_comment":
        return _service.delete_comment(args.get("commentId"))

    if op == "_state":
        return _service.state(args.get("postId"))

    if op == "_audit":
        return _service.audit()

    raise ValueError(f"unknown op: {op}")
