import { json, parseBody, parseQuery, route } from "@/server/http";
import { FolderCreateSchema, FolderQuerySchema } from "@/server/schemas";
import { createFolder, listFolders } from "@/server/services/folders";

export const dynamic = "force-dynamic";

export const GET = route(async ({ req }) => json(await listFolders(parseQuery(req, FolderQuerySchema))));

export const POST = route(async ({ req }) => {
  const body = await parseBody(req, FolderCreateSchema);
  return json(await createFolder(body), { status: 201 });
});
