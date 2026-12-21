import { organiserGuard, type Ctx } from "@/lib/guard";
import { bad, db, istInputToEpoch, json } from "@/lib/util";
import { PASS_COLORS, type PassColor } from "@/lib/passes";

export async function PATCH(req: Request, { params }: Ctx<{ id: string; tierId: string }>) {
  const { id, tierId } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const b = (await req.json()) as Record<string, any>;
  const t = await db().prepare("SELECT * FROM tiers WHERE id=? AND event_id=?").bind(tierId, id).first<any>();
  if (!t) return bad("Tier not found", 404);
  const price = b.price !== undefined ? Math.max(0, Math.round(+b.price * 100)) : t.price_paise;
  const qty = b.quantity !== undefined ? Math.max(0, Math.floor(+b.quantity)) : t.quantity;
  try {
    await db()
      .prepare(`UPDATE tiers SET name=?,description=?,price_paise=?,quantity=?,admits=?,max_per_order=?,sales_end_at=?,active=?,color=? WHERE id=?`)
      .bind(
        b.name !== undefined ? String(b.name).trim() : t.name,
        b.description !== undefined ? String(b.description) : t.description,
        price, qty,
        b.admits !== undefined ? Math.max(1, Math.floor(+b.admits)) : t.admits,
        b.max_per_order !== undefined ? Math.max(1, Math.floor(+b.max_per_order)) : t.max_per_order,
        b.sales_end_at !== undefined ? istInputToEpoch(b.sales_end_at) : t.sales_end_at,
        b.active !== undefined ? (b.active ? 1 : 0) : t.active,
        b.color !== undefined ? (PASS_COLORS[b.color as PassColor] ? b.color : null) : t.color,
        tierId,
      )
      .run();
  } catch (e) {
    if (String(e).includes("CHECK")) return bad(`Can't go below ${t.reserved} — that many are already sold or on hold.`, 409);
    throw e;
  }
  return json({ ok: true });
}

export async function DELETE(req: Request, { params }: Ctx<{ id: string; tierId: string }>) {
  const { id, tierId } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const used = await db().prepare("SELECT COUNT(*) AS n FROM order_items WHERE tier_id=?").bind(tierId).first<{ n: number }>();
  if (used!.n > 0) {
    await db().prepare("UPDATE tiers SET active=0 WHERE id=? AND event_id=?").bind(tierId, id).run();
    return json({ ok: true, hidden: true });
  }
  await db().prepare("DELETE FROM tiers WHERE id=? AND event_id=?").bind(tierId, id).run();
  return json({ ok: true });
}
