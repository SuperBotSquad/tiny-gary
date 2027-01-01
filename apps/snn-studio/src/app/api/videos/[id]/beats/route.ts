import { prisma } from "@/server/db";
import { json, parseBody, route } from "@/server/http";
import { BeatCreateSchema } from "@/server/schemas";
import { addBeat } from "@/server/services/beats";
import { serializeAsset } from "@/server/services/assets";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => {
  const beats = await prisma.beat.findMany({
    where: { videoId: params.id },
    orderBy: { order: "asc" },
    include: { takes: { orderBy: { takeNumber: "asc" }, include: { asset: true } }, comments: { orderBy: { createdAt: "asc" } } },
  });
  return json(beats.map((b) => ({ ...b, takes: b.takes.map((t) => ({ ...t, asset: serializeAsset(t.asset, { withWaveform: true }) })) })));
});

export const POST = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, BeatCreateSchema);
  return json(await addBeat(params.id, body), { status: 201 });
});
