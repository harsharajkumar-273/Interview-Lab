import { CommentService } from './commentService.mjs';

let service = new CommentService();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      service = new CommentService();
      return { ok: true };

    case 'add_comment':
      return service.addComment(args.postId, args.authorId, args.body, args.parentId ?? null);

    case 'list_comments':
      return service.listComments(args.postId, args.limit, args.cursor ?? null);

    case 'delete_comment':
      return service.deleteComment(args.commentId);

    case '_state':
      return service.state(args.postId);

    case '_audit':
      return service.audit();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
