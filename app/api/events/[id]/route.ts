import { organiserGuard, type Ctx } from "@/lib/guard";
import { bad, db, epochToIstInput, istInputToEpoch, json, urlToken } from "@/lib/util";
import { releaseExpired } from "@/lib/orders";

export async function GET(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  await releaseExpired(id);
  const tiers = (await db().prepare("SELECT * FROM tiers WHERE event_id=? ORDER BY sort, rowid").bind(id).all()).results;
  return json({
    event: { ...g.event, starts_at_input: epochToIstInput(g.event.starts_at), sales_close_at_input: epochToIstInput(g.event.sales_close_at), ends_at_input: epochToIstInput(g.event.ends_at) },
    tiers: tiers.map((t: any) => ({ ...t, sales_end_at_input: epochToIstInput(t.sales_end_at), sales_start_at_input: epochToIstInput(t.sales_start_at) })),
  });
}

export async function PATCH(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const b = (await req.json()) as Record<string, any>;
  const e = g.event;
  if (b.rotate_scan_key) {
    await db().prepare("UPDATE events SET scan_key=? WHERE id=?").bind(urlToken(20), id).run();
    return json({ ok: true });
  }
  const next = {
    name: b.name !== undefined ? String(b.name).trim() : e.name,
    starts_at: b.starts_at !== undefined ? istInputToEpoch(b.starts_at) : e.starts_at,
    venue: b.venue !== undefined ? String(b.venue).trim() : e.venue,
    city: b.city !== undefined ? String(b.city).trim() : e.city,
    description: b.description !== undefined ? String(b.description).trim() : e.description,
    sales_open: b.sales_open !== undefined ? (b.sales_open ? 1 : 0) : e.sales_open,
    sales_close_at: b.sales_close_at !== undefined ? istInputToEpoch(b.sales_close_at) : e.sales_close_at,
    upi_vpa: b.upi_vpa !== undefined ? String(b.upi_vpa).trim() : e.upi_vpa,
    upi_payee: b.upi_payee !== undefined ? String(b.upi_payee).trim() : e.upi_payee,
    auto_confirm: b.auto_confirm !== undefined ? (b.auto_confirm ? 1 : 0) : e.auto_confirm,
    organiser_name: b.organiser_name !== undefined ? String(b.organiser_name).trim().slice(0, 60) : e.organiser_name,
    organiser_phone: b.organiser_phone !== undefined ? String(b.organiser_phone).replace(/[^\d+]/g, "").slice(0, 15) : e.organiser_phone,
    age_note: b.age_note !== undefined ? String(b.age_note).trim().slice(0, 20) : e.age_note,
    ends_at: b.ends_at !== undefined ? istInputToEpoch(b.ends_at) : e.ends_at,
  };
  if (!next.name || next.name.length < 3) return bad("Event name is too short");
  if (!next.starts_at) return bad("Pick a valid date");
  if (next.sales_open && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(next.upi_vpa)) return bad("Add a valid UPI ID (like name@okhdfcbank) before opening sales");
  await db()
    .prepare(
      `UPDATE events SET name=?,starts_at=?,venue=?,city=?,description=?,sales_open=?,sales_close_at=?,upi_vpa=?,upi_payee=?,auto_confirm=?,organiser_name=?,organiser_phone=?,age_note=?,ends_at=? WHERE id=?`,
    )
    .bind(next.name, next.starts_at, next.venue, next.city, next.description, next.sales_open, next.sales_close_at, next.upi_vpa, next.upi_payee, next.auto_confirm, next.organiser_name, next.organiser_phone, next.age_note, next.ends_at, id)
    .run();
  return json({ ok: true });
}
