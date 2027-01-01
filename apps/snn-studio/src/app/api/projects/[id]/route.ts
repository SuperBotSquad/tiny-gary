import { json, parseBody, route } from "@/server/http";
import { ProjectUpdateSchema } from "@/server/schemas";
import { deleteProject, findProjectId, getProject, updateProject } from "@/server/services/projects";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => json(await getProject(params.id)));

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, ProjectUpdateSchema);
  const id = await findProjectId(params.id);
  return json(await updateProject(id, body));
});

export const DELETE = route<P>(async ({ params }) => {
  const id = await findProjectId(params.id);
  return json(await deleteProject(id));
});
