import { prisma } from "@/server/db";
import { json, notFound, parseBody, route } from "@/server/http";
import { BeatUpdateSchema } from "@/server/schemas";
import { deleteBeat, updateBeat } from "@/server/services/beats";
import { serializeAsset } from "@/server/services/assets";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => {
  const beat = await prisma.beat.findUnique({
    where: { id: params.id },
    include: {
      takes: { orderBy: { takeNumber: "asc" }, include: { asset: true } },
      comments: { orderBy: { createdAt: "asc" } },
      // Lets a client file an asset or a comment against a beat without loading the whole video.
      video: { select: { id: true, projectId: true, title: true } },
    },
  });
  if (!beat) throw notFound("Beat");
  return json({ ...beat, takes: beat.takes.map((t) => ({ ...t, asset: serializeAsset(t.asset, { withWaveform: true }) })) });
});

export const PATCH = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, BeatUpdateSchema);
  return json(await updateBeat(params.id, body, actor));
});

export const DELETE = route<P>(async ({ params }) => json(await deleteBeat(params.id)));
