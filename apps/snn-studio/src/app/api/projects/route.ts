import { json, parseBody, route } from "@/server/http";
import { ProjectCreateSchema } from "@/server/schemas";
import { createProject, listProjects } from "@/server/services/projects";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await listProjects()));

export const POST = route(async ({ req }) => {
  const body = await parseBody(req, ProjectCreateSchema);
  return json(await createProject(body), { status: 201 });
});
