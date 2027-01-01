import { json, parseBody, route } from "@/server/http";
import { TagCreateSchema } from "@/server/schemas";
import { createTag, ensureDefaultTags, listTags } from "@/server/services/tags";

export const dynamic = "force-dynamic";

export const GET = route(async ({ req }) => {
  await ensureDefaultTags();
  const category = new URL(req.url).searchParams.get("category") ?? undefined;
  return json(await listTags(category));
});

export const POST = route(async ({ req }) => {
  const body = await parseBody(req, TagCreateSchema);
  return json(await createTag(body), { status: 201 });
});
