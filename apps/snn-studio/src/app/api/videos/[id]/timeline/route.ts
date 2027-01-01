import { json, route } from "@/server/http";
import { getTimeline } from "@/server/services/timeline";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => json(await getTimeline(params.id)));
