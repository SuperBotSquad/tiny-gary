import { json, route } from "@/server/http";
import { duplicateBeat } from "@/server/services/beats";

export const dynamic = "force-dynamic";

type P = { id: string };

export const POST = route<P>(async ({ params, actor }) => {
  return json(await duplicateBeat(params.id, actor), { status: 201 });
});
