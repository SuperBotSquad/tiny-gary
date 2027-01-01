import { prisma } from "@/server/db";
import { json, parseBody, route } from "@/server/http";
import { VideoCreateSchema } from "@/server/schemas";
import { findProjectId } from "@/server/services/projects";
import { createVideo } from "@/server/services/videos";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => {
  const projectId = await findProjectId(params.id);
  const videos = await prisma.video.findMany({
    where: { projectId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    include: { assemblies: { orderBy: { createdAt: "desc" }, take: 3 }, _count: { select: { beats: true } } },
  });
  return json(videos.map((v) => ({ ...v, beatCount: v._count.beats })));
});

export const POST = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, VideoCreateSchema);
  const projectId = await findProjectId(params.id);
  return json(await createVideo(projectId, body, actor), { status: 201 });
});
