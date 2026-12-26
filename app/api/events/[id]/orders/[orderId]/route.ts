import { organiserGuard, type Ctx } from "@/lib/guard";
import { cancelOrder, closeLatePayment, markPaid } from "@/lib/orders";
import { bad, db, json } from "@/lib/util";

export async function POST(req: Request, { params }: Ctx<{ id: string; orderId: string }>) {
  const { id, orderId } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const o = await db().prepare("SELECT id, status, payment_ref FROM orders WHERE id=? AND event_id=?").bind(orderId, id).first<{ id: string; status: string; payment_ref: string | null }>();
  if (!o) return bad("Order not found", 404);
  const { action, force } = (await req.json()) as { action: "confirm" | "reject"; force?: boolean };
  if (action === "confirm") {
    if (o.status === "pending" && !o.payment_ref && !force) {
      return bad("This buyer has not submitted a UTR yet. Ask them to submit payment details or confirm with force.", 409);
    }
    const ok = await markPaid(orderId, null);
    return ok ? json({ ok: true }) : bad("Still sold out, so passes can't be issued. Add seats to this ticket type, or refund the buyer.", 409);
  }
  if (action === "reject") return json({ ok: o.status === "expired" ? await closeLatePayment(orderId) : await cancelOrder(orderId) });
  return bad("Unknown action");
}
