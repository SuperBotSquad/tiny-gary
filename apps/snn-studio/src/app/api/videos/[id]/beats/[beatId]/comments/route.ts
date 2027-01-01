import { prisma } from "@/server/db";
import { json, parseBody, route } from "@/server/http";
import { CommentCreateSchema } from "@/server/schemas";
import { addComment } from "@/server/services/beats";

export const dynamic = "force-dynamic";

type P = { id: string; beatId: string };

export const GET = route<P>(async ({ params }) =>
  json(await prisma.comment.findMany({ where: { beatId: params.beatId }, orderBy: { createdAt: "asc" } })),
);

export const POST = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, CommentCreateSchema);
  return json(await addComment(params.id, params.beatId, body, actor), { status: 201 });
});
