import type { Ctx } from "@/lib/guard";
import { createOrder, HoldLimitError, releaseExpired, salesState, SoldOutError, tierState, type EventRow, type TierRow } from "@/lib/orders";
import { bad, cleanPhone, clientKey, db, json } from "@/lib/util";

export async function POST(req: Request, { params }: Ctx<{ slug: string }>) {
  const { slug } = await params;
  const event = await db().prepare("SELECT * FROM events WHERE slug=?").bind(slug).first<EventRow>();
  if (!event) return bad("Event not found", 404);
  const s = salesState(event);
  if (!s.open) return bad(s.reason!, 409);
  if (event.payment_provider === "upi" && !event.upi_vpa) return bad("Organiser hasn't set up payments yet.", 409);

  let b: { items?: { tier_id: string; qty: number }[]; name?: string; phone?: string; email?: string; guests?: string[] };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Invalid JSON body", 400);
  }
  const name = (b.name || "").trim().slice(0, 80);
  const phone = cleanPhone(b.phone || "");
  const email = (b.email || "").trim().toLowerCase().slice(0, 120);
  if (name.length < 2) return bad("Enter your name");
  if (!phone) return bad("Enter a valid 10-digit mobile number");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad("That email doesn't look right");

  await releaseExpired(event.id);
  const tiers = (await db().prepare("SELECT * FROM tiers WHERE event_id=? ORDER BY sort, rowid").bind(event.id).all<TierRow>()).results;
  const qtyByTier = new Map<string, number>();
  for (const it of b.items || []) {
    const qty = Math.floor(+it.qty || 0);
    if (qty <= 0) continue;
    qtyByTier.set(it.tier_id, (qtyByTier.get(it.tier_id) || 0) + qty);
  }
  const items: { tier: TierRow; qty: number }[] = [];
  for (const [tierId, qty] of qtyByTier) {
    const tier = tiers.find((t) => t.id === tierId);
    if (!tier) return bad("Unknown ticket type");
    const st = tierState(tier);
    if (st === "sold_out") return bad(`${tier.name} is sold out`, 409);
    if (st !== "on_sale") return bad(`${tier.name} is not on sale right now`, 409);
    if (qty > tier.max_per_order) return bad(`Max ${tier.max_per_order} ${tier.name} per order`);
    items.push({ tier, qty });
  }
  if (!items.length) return bad("Pick at least one pass");
  items.sort((a, b) => tiers.indexOf(a.tier) - tiers.indexOf(b.tier));
  if (items.reduce((s, i) => s + i.qty, 0) > 20) return bad("Max 20 tickets per order");

  try {
    const guests = Array.isArray(b.guests) ? b.guests.map((g) => String(g ?? "")) : [];
    const order = await createOrder({ event, items, buyer: { name, phone, email }, guests, clientKey: await clientKey(req) });
    return json({ token: order.token });
  } catch (e) {
    if (e instanceof SoldOutError) return bad(e.message, 409);
    if (e instanceof HoldLimitError) return bad(e.message, 429);
    throw e;
  }
}
