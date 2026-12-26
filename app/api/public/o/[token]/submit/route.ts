import type { Ctx } from "@/lib/guard";
import { markPaid, rehold, saveLatePayment, type EventRow, type OrderRow } from "@/lib/orders";
import { getProvider } from "@/lib/payments";
import { bad, db, json } from "@/lib/util";

export async function POST(req: Request, { params }: Ctx<{ token: string }>) {
  const { token } = await params;
  const order = await db().prepare("SELECT * FROM orders WHERE token=?").bind(token).first<OrderRow>();
  if (!order) return bad("Order not found", 404);
  if (order.status === "paid") return json({ status: "paid" });
  if (order.status === "submitted") return json({ status: "submitted" });
  if (order.status === "cancelled") return bad("This order was cancelled. Please book again.", 409);
  const event = (await db().prepare("SELECT * FROM events WHERE id=?").bind(order.event_id).first<EventRow>())!;
  let payload: Record<string, string>;
  try {
    payload = (await req.json()) as Record<string, string>;
  } catch {
    return bad("Invalid JSON body", 400);
  }
  const r = await getProvider(order.payment_provider).submit(order, event, payload);
  if (!r.ok) return bad(r.error);

  // Duplicate UTR on the same event = someone reusing a screenshot.
  const dupe = await db()
    .prepare("SELECT 1 FROM orders WHERE event_id=? AND payment_ref=? AND id<>? AND status IN ('submitted','paid','expired')")
    .bind(order.event_id, r.ref, order.id)
    .first();
  if (dupe) return bad("This transaction ID was already used for another booking.", 409);

  // Seats are gone but the money may have moved: keep the UTR so the organiser can refund.
  const soldOut = async () =>
    (await saveLatePayment(order.id, r.ref))
      ? json({ status: "expired", late: true })
      : bad("This order was cancelled. Please contact the organiser with your order code.", 409);

  const isUniqueErr = (e: unknown) => String((e as Error)?.message || e).includes("UNIQUE constraint failed");

  if (r.status === "paid") {
    try {
      const ok = await markPaid(order.id, r.ref);
      if (!ok) return await soldOut();
      return json({ status: "paid" });
    } catch (e) {
      if (isUniqueErr(e)) return bad("This transaction ID was already used for another booking.", 409);
      throw e;
    }
  }
  if (order.status === "expired") {
    // Paid after the hold lapsed: re-grab the seats atomically, or tell them it's gone.
    if (!(await rehold(order.id))) return await soldOut();
  }
  const setSubmitted = () =>
    db().prepare("UPDATE orders SET status='submitted', payment_ref=? WHERE id=? AND status IN ('pending','submitted')").bind(r.ref, order.id).run();
  try {
    if (!(await setSubmitted()).meta.changes) {
      // Hold expired in the instant between our read and write.
      if (!(await rehold(order.id))) return await soldOut();
      await setSubmitted();
    }
  } catch (e) {
    if (isUniqueErr(e)) return bad("This transaction ID was already used for another booking.", 409);
    throw e;
  }
  return json({ status: "submitted" });
}
