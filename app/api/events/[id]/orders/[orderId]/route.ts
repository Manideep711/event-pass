import { organiserGuard, type Ctx } from "@/lib/guard";
import { cancelOrder, markPaid } from "@/lib/orders";
import { bad, db, json } from "@/lib/util";

export async function POST(req: Request, { params }: Ctx<{ id: string; orderId: string }>) {
  const { id, orderId } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const o = await db().prepare("SELECT id FROM orders WHERE id=? AND event_id=?").bind(orderId, id).first();
  if (!o) return bad("Order not found", 404);
  const { action } = (await req.json()) as { action: "confirm" | "reject" };
  if (action === "confirm") {
    const ok = await markPaid(orderId, null);
    return ok ? json({ ok: true }) : bad("Couldn't confirm — the tickets sold out after this hold expired. Refund the buyer.", 409);
  }
  if (action === "reject") return json({ ok: await cancelOrder(orderId) });
  return bad("Unknown action");
}
