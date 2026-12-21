import { organiserGuard, type Ctx } from "@/lib/guard";
import { eventStats, releaseExpired } from "@/lib/orders";
import { json } from "@/lib/util";

export async function GET(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  await releaseExpired(id);
  return json(await eventStats(id), 200, { "cache-control": "no-store" });
}
