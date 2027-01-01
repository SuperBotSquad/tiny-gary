import { json, parseBody, route } from "@/server/http";
import { NoteCreateSchema } from "@/server/schemas";
import { addProjectComment, listProjectComments } from "@/server/services/comments";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => json(await listProjectComments(params.id)));

export const POST = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, NoteCreateSchema);
  return json(await addProjectComment(params.id, body, actor), { status: 201 });
});
