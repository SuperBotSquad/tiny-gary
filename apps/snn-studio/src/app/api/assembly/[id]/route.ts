import { json, route } from "@/server/http";
import { deleteAssembly, getAssembly } from "@/server/services/assembly";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => json(await getAssembly(params.id)));

export const DELETE = route<P>(async ({ params }) => json(await deleteAssembly(params.id)));
