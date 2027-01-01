import { json, parseBody, route } from "@/server/http";
import { FolderUpdateSchema } from "@/server/schemas";
import { deleteFolder, updateFolder } from "@/server/services/folders";

export const dynamic = "force-dynamic";

type P = { id: string };

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, FolderUpdateSchema);
  return json(await updateFolder(params.id, body));
});

export const DELETE = route<P>(async ({ params }) => json(await deleteFolder(params.id)));
