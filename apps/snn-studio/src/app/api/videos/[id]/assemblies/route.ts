import { json, parseBody, route } from "@/server/http";
import { AssemblyImportSchema } from "@/server/schemas";
import { importAssembly, listAssemblies } from "@/server/services/assembly";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => json(await listAssemblies(params.id)));

/** Attach an existing library asset as a finished render of this video. */
export const POST = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, AssemblyImportSchema);
  return json(await importAssembly(params.id, body, actor), { status: 201 });
});
