import { organiserGuard, type Ctx } from "@/lib/guard";
import { db, json } from "@/lib/util";

/** Orders waiting for the organiser to match a UTR against their bank/UPI app. */
export async function GET(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const rows = (
    await db()
      .prepare(
        `SELECT o.id,o.code,o.buyer_name,o.phone,o.amount_paise,o.payment_ref,o.status,o.created_at,
           (SELECT GROUP_CONCAT(oi.qty || '× ' || t.name, ', ') FROM order_items oi JOIN tiers t ON t.id=oi.tier_id WHERE oi.order_id=o.id) AS items
         FROM orders o WHERE o.event_id=? AND o.status='submitted' ORDER BY o.created_at`,
      )
      .bind(id)
      .all()
  ).results;
  return json({ orders: rows }, 200, { "cache-control": "no-store" });
}
