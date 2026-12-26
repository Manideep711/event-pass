import { db, newId, randomCode, ticketCode, urlToken } from "./util";

export type TierRow = {
  id: string;
  event_id: string;
  name: string;
  description: string;
  price_paise: number;
  quantity: number;
  reserved: number;
  admits: number;
  max_per_order: number;
  sales_start_at: number | null;
  sales_end_at: number | null;
  active: number;
  sort: number;
  color: string | null;
};
export type EventRow = {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  starts_at: number;
  venue: string;
  city: string;
  description: string;
  poster_id: string | null;
  sales_open: number;
  sales_close_at: number | null;
  payment_provider: string;
  upi_vpa: string;
  upi_payee: string;
  auto_confirm: number;
  hold_minutes: number;
  scan_key: string;
  created_at: number;
  organiser_name: string;
  organiser_phone: string;
  age_note: string;
  ends_at: number | null;
};
export type OrderRow = {
  id: string;
  event_id: string;
  token: string;
  code: string;
  buyer_name: string;
  phone: string;
  email: string;
  amount_paise: number;
  status: "pending" | "submitted" | "paid" | "expired" | "cancelled";
  payment_provider: string;
  payment_ref: string | null;
  created_at: number;
  expires_at: number;
  paid_at: number | null;
  guests_json?: string | null;
};

/** Give back seats held by unpaid orders whose hold timed out. One transaction. */
export async function releaseExpired(eventId: string, now = Date.now()) {
  await db().batch([
    db()
      .prepare(
        `UPDATE tiers SET reserved = reserved - COALESCE((
           SELECT SUM(oi.qty) FROM order_items oi JOIN orders o ON o.id = oi.order_id
           WHERE oi.tier_id = tiers.id AND o.status = 'pending' AND o.expires_at < ?1), 0)
         WHERE event_id = ?2`,
      )
      .bind(now, eventId),
    db().prepare(`UPDATE orders SET status='expired' WHERE event_id=?2 AND status='pending' AND expires_at < ?1`).bind(now, eventId),
  ]);
}

export function salesState(event: EventRow, now = Date.now()): { open: boolean; reason?: string } {
  if (!event.sales_open) return { open: false, reason: "Ticket sales are not open yet." };
  if (event.sales_close_at && now > event.sales_close_at) return { open: false, reason: "Ticket sales have closed." };
  if (now > (event.ends_at ?? event.starts_at + 6 * 3600_000)) return { open: false, reason: "This event is over." };
  return { open: true };
}
export function tierState(t: TierRow, now = Date.now()): "on_sale" | "sold_out" | "not_started" | "ended" | "hidden" {
  if (!t.active) return "hidden";
  if (t.sales_start_at && now < t.sales_start_at) return "not_started";
  if (t.sales_end_at && now > t.sales_end_at) return "ended";
  if (t.reserved >= t.quantity) return "sold_out";
  return "on_sale";
}

export class SoldOutError extends Error {}
export class HoldLimitError extends Error {}

/**
 * Seats one buyer may keep without a confirmed payment. Orders waiting for the organiser's
 * check count too, or a made-up UTR would get around the limit. A first booking is always
 * allowed, whatever its size. The network limit is looser because mobile operators put many
 * customers behind one address.
 */
export const MAX_UNPAID_PER_PHONE = 10;
export const MAX_UNPAID_PER_NETWORK = 30;

/** SQL that is true while this buyer may hold `qty` more seats. Runs inside the order's own transaction. */
function withinHoldLimit(eventId: string, phone: string, clientKey: string | null, qty: number): { sql: string; args: (string | number)[] } {
  const held = (col: string) =>
    `COALESCE((SELECT SUM(hi.qty) FROM order_items hi JOIN orders ho ON ho.id = hi.order_id
       WHERE ho.event_id = ? AND ho.${col} = ? AND ho.amount_paise > 0 AND ho.status IN ('pending','submitted')), 0)`;
  const check = (col: string, val: string, max: number) => ({
    sql: `(${held(col)} = 0 OR ${held(col)} + ? <= ?)`,
    args: [eventId, val, eventId, val, qty, max],
  });
  const parts = [check("phone", phone, MAX_UNPAID_PER_PHONE)];
  if (clientKey) parts.push(check("client_key", clientKey, MAX_UNPAID_PER_NETWORK));
  return { sql: parts.map((p) => p.sql).join(" AND "), args: parts.flatMap((p) => p.args) };
}

/**
 * Create an order and hold its seats — atomically.
 *
 * All tier increments + the order insert run in ONE D1 batch (= one SQLite
 * transaction). tiers has CHECK(reserved <= quantity), so if any tier would
 * oversell, that UPDATE throws and the entire batch rolls back: no partial
 * holds, no oversell, no matter how many buyers hit "Pay" at the same second.
 */
export async function createOrder(input: {
  event: EventRow;
  items: { tier: TierRow; qty: number }[];
  buyer: { name: string; phone: string; email: string };
  /** One name per person, in pass order (tier sort order, then admits). Missing names fall back to the buyer's. */
  guests?: string[];
  /** Keyed hash of the buyer's network address, for the unpaid-seat limit. */
  clientKey?: string | null;
}): Promise<OrderRow> {
  const { event, items, buyer } = input;
  const heads = items.reduce((s, i) => s + i.qty * i.tier.admits, 0);
  const guests = (input.guests || []).slice(0, heads).map((g) => String(g || "").trim().slice(0, 60));
  const now = Date.now();
  const amount = items.reduce((s, i) => s + i.tier.price_paise * i.qty, 0);
  const order: OrderRow = {
    id: newId(),
    event_id: event.id,
    token: urlToken(),
    code: "EP" + randomCode(6),
    buyer_name: buyer.name,
    phone: buyer.phone,
    email: buyer.email,
    amount_paise: amount,
    status: "pending",
    payment_provider: event.payment_provider,
    payment_ref: null,
    created_at: now,
    expires_at: now + event.hold_minutes * 60_000,
    paid_at: null,
  };
  const clientKey = input.clientKey || null;
  const seats = items.reduce((s, i) => s + i.qty, 0);
  // Free orders are confirmed at once, so they never sit on unpaid seats.
  const limit = amount > 0 ? withinHoldLimit(event.id, buyer.phone, clientKey, seats) : { sql: "1", args: [] };
  const stmts: D1PreparedStatement[] = [];
  for (const { tier, qty } of items) {
    stmts.push(
      db()
        .prepare(`UPDATE tiers SET reserved = reserved + ? WHERE id = ? AND event_id = ? AND active = 1 AND ${limit.sql}`)
        .bind(qty, tier.id, event.id, ...limit.args),
    );
  }
  stmts.push(
    db()
      .prepare(
        `INSERT INTO orders (id,event_id,token,code,buyer_name,phone,email,amount_paise,status,payment_provider,created_at,expires_at,guests_json,client_key)
         SELECT ?,?,?,?,?,?,?,?,'pending',?,?,?,?,? WHERE ${limit.sql}`,
      )
      .bind(order.id, event.id, order.token, order.code, buyer.name, buyer.phone, buyer.email, amount, event.payment_provider, now, order.expires_at, JSON.stringify(guests), clientKey, ...limit.args),
  );
  for (const { tier, qty } of items) {
    stmts.push(
      db().prepare(`INSERT INTO order_items (order_id,tier_id,qty,price_paise) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)`).bind(order.id, tier.id, qty, tier.price_paise, order.id),
    );
  }
  try {
    const res = await db().batch(stmts);
    // No order row = the unpaid-seat limit stopped the whole batch; nothing was held.
    if (!res[items.length].meta.changes) {
      throw new HoldLimitError("You already have passes on hold that aren't paid or confirmed yet. Finish that booking first, or try again in a few minutes.");
    }
    // An inactive tier matches 0 rows instead of throwing — treat as unavailable.
    for (let i = 0; i < items.length; i++) {
      if (!res[i].meta.changes) {
        await cancelOrder(order.id);
        throw new SoldOutError(`${items[i].tier.name} is not available`);
      }
    }
  } catch (e) {
    if (e instanceof SoldOutError || e instanceof HoldLimitError) throw e;
    if (String((e as Error)?.message || e).includes("CHECK constraint failed")) {
      throw new SoldOutError("Not enough passes left — someone just grabbed the last ones.");
    }
    throw e;
  }
  if (amount === 0) await markPaid(order.id, "FREE");
  return order;
}

/**
 * The ONE place tickets are issued. Idempotent: safe to call twice
 * (organiser double-tap, Razorpay webhook + browser callback, retries).
 * Tickets use INSERT OR IGNORE on UNIQUE(order_id, seq), guarded on status='paid'.
 * One QR per person: a Couple pass (admits 2) becomes two tickets, each with its own name.
 */
export async function markPaid(orderId: string, ref: string | null, attempt = 0): Promise<boolean> {
  const order = await db().prepare(`SELECT * FROM orders WHERE id=?`).bind(orderId).first<OrderRow>();
  if (!order) return false;
  if (order.status === "expired") {
    if (!(await rehold(orderId))) return false; // sold out meanwhile — organiser must refund
  } else if (order.status === "cancelled") {
    return false;
  }
  const items = (
    await db()
      .prepare(`SELECT oi.tier_id, oi.qty, t.admits FROM order_items oi JOIN tiers t ON t.id = oi.tier_id WHERE oi.order_id=? ORDER BY t.sort, t.rowid`)
      .bind(orderId)
      .all<{ tier_id: string; qty: number; admits: number }>()
  ).results;
  let guests: string[] = [];
  try { guests = JSON.parse(order.guests_json || "[]"); } catch {}
  const first = order.buyer_name.split(" ")[0];
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [
    db()
      .prepare(`UPDATE orders SET status='paid', paid_at=?, payment_ref=COALESCE(?, payment_ref) WHERE id=? AND status IN ('pending','submitted','paid')`)
      .bind(now, ref, orderId),
  ];
  let seq = 0;
  for (const it of items) {
    for (let k = 0; k < it.qty; k++) {
      for (let p = 1; p <= it.admits; p++) {
        const name = guests[seq] || (seq === 0 ? order.buyer_name : `Guest of ${first}`);
        seq++;
        stmts.push(
          db()
            .prepare(
              `INSERT OR IGNORE INTO tickets (id,code,order_id,seq,event_id,tier_id,holder_name,admits,party_size,party_pos,created_at)
               SELECT ?,?,?,?,?,?,?,1,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='paid')`,
            )
            .bind(newId(), ticketCode(), orderId, seq, order.event_id, it.tier_id, name, it.admits, p, now, orderId),
        );
      }
    }
  }
  const res = await db().batch(stmts);
  if (!res[0].meta.changes) {
    // Status moved under us (e.g. hold expired this instant) — retry once via rehold.
    return attempt === 0 ? markPaid(orderId, ref, 1) : false;
  }
  return true;
}

/** A buyer paid after their hold lapsed: grab the seats again, atomically, or fail if sold out. */
export async function rehold(orderId: string): Promise<boolean> {
  const items = (await db().prepare(`SELECT tier_id, qty FROM order_items WHERE order_id=?`).bind(orderId).all<{ tier_id: string; qty: number }>()).results;
  try {
    const res = await db().batch([
      ...items.map((i) =>
        db()
          .prepare(`UPDATE tiers SET reserved = reserved + ? WHERE id = ? AND EXISTS (SELECT 1 FROM orders WHERE id=? AND status='expired')`)
          .bind(i.qty, i.tier_id, orderId),
      ),
      db().prepare(`UPDATE orders SET status='submitted' WHERE id=? AND status='expired'`).bind(orderId),
    ]);
    return (res[res.length - 1].meta.changes ?? 0) > 0;
  } catch {
    return false;
  }
}

/**
 * Paid too late and the seats are gone: keep the UTR on the expired order so the organiser
 * can see who to refund. "Expired with a payment_ref" is what marks a late payment.
 */
export async function saveLatePayment(orderId: string, ref: string): Promise<boolean> {
  const r = await db().prepare(`UPDATE orders SET payment_ref=? WHERE id=? AND status='expired'`).bind(ref, orderId).run();
  return (r.meta.changes ?? 0) > 0;
}

/** Orders the organiser must act on: payment claims, plus late payments that need a refund. */
export const NEEDS_ORGANISER = `(status='submitted' OR (status='expired' AND payment_ref IS NOT NULL))`;

/** Organiser has refunded (or couldn't find) a late payment. Its seats were already released. */
export async function closeLatePayment(orderId: string): Promise<boolean> {
  const r = await db().prepare(`UPDATE orders SET status='cancelled' WHERE id=? AND status='expired' AND payment_ref IS NOT NULL`).bind(orderId).run();
  return (r.meta.changes ?? 0) > 0;
}

/** Organiser rejects a payment claim (or a hold is abandoned): release seats, once. */
export async function cancelOrder(orderId: string): Promise<boolean> {
  const res = await db().batch([
    db()
      .prepare(
        `UPDATE tiers SET reserved = reserved - (SELECT qty FROM order_items WHERE order_id=?1 AND tier_id=tiers.id)
         WHERE id IN (SELECT tier_id FROM order_items WHERE order_id=?1)
           AND EXISTS (SELECT 1 FROM orders WHERE id=?1 AND status IN ('pending','submitted'))`,
      )
      .bind(orderId),
    db().prepare(`UPDATE orders SET status='cancelled' WHERE id=? AND status IN ('pending','submitted')`).bind(orderId),
  ]);
  return (res[1].meta.changes ?? 0) > 0;
}

export async function eventStats(eventId: string) {
  const tiers = (
    await db()
      .prepare(
        `SELECT t.id, t.name, t.price_paise, t.quantity, t.reserved, t.admits,
           COALESCE((SELECT SUM(oi.qty) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.tier_id=t.id AND o.status='paid'),0) AS sold,
           COALESCE((SELECT SUM(oi.qty*oi.price_paise) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.tier_id=t.id AND o.status='paid'),0) AS revenue,
           (SELECT COUNT(*) FROM tickets k WHERE k.tier_id=t.id AND k.status='valid' AND k.checked_in_at IS NOT NULL) AS checked_in
         FROM tiers t WHERE t.event_id=? ORDER BY t.sort, t.rowid`,
      )
      .bind(eventId)
      .all<{ id: string; name: string; price_paise: number; quantity: number; reserved: number; admits: number; sold: number; revenue: number; checked_in: number }>()
  ).results;
  const totals = await db()
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM tickets WHERE event_id=?1 AND status='valid') AS tickets,
         (SELECT COALESCE(SUM(admits),0) FROM tickets WHERE event_id=?1 AND status='valid') AS heads,
         (SELECT COUNT(*) FROM tickets WHERE event_id=?1 AND status='valid' AND checked_in_at IS NOT NULL) AS checked_in,
         (SELECT COALESCE(SUM(admits),0) FROM tickets WHERE event_id=?1 AND status='valid' AND checked_in_at IS NOT NULL) AS heads_in,
         (SELECT COALESCE(SUM(amount_paise),0) FROM orders WHERE event_id=?1 AND status='paid') AS revenue,
         (SELECT COUNT(*) FROM orders WHERE event_id=?1 AND ${NEEDS_ORGANISER}) AS to_verify,
         (SELECT COUNT(*) FROM orders WHERE event_id=?1 AND status='pending') AS holding`,
    )
    .bind(eventId)
    .first<{ tickets: number; heads: number; checked_in: number; heads_in: number; revenue: number; to_verify: number; holding: number }>();
  return { tiers, totals: totals!, at: Date.now() };
}
