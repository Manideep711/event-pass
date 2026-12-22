import { organiserGuard, type Ctx } from "@/lib/guard";
import { db, slugify } from "@/lib/util";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formula injection (including leading whitespace/tabs/CR), then quote.
  const safe = /^[\s]*[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
const ist = (ms: number | null) =>
  ms ? new Date(ms + 330 * 60000).toISOString().replace("T", " ").slice(0, 16) : "";

export async function GET(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const rows = (
    await db()
      .prepare(
        `SELECT k.code, k.holder_name, o.phone, o.email, t.name AS tier, k.admits, oi.price_paise, o.code AS order_code,
           o.payment_ref, o.paid_at, k.checked_in_at, k.status
         FROM tickets k JOIN tiers t ON t.id=k.tier_id JOIN orders o ON o.id=k.order_id
         JOIN order_items oi ON oi.order_id=o.id AND oi.tier_id=k.tier_id
         WHERE k.event_id=? ORDER BY o.paid_at, k.seq`,
      )
      .bind(id)
      .all<any>()
  ).results;
  const header = ["Ticket", "Name", "Phone", "Email", "Tier", "Admits", "Price (₹)", "Order", "UTR / Payment ref", "Paid at (IST)", "Checked in at (IST)", "Status"];
  const lines = [header.map(cell).join(",")];
  for (const r of rows) {
    lines.push(
      [r.code, r.holder_name, r.phone, r.email, r.tier, r.admits, (r.price_paise / 100).toFixed(2), r.order_code, r.payment_ref, ist(r.paid_at), ist(r.checked_in_at), r.status]
        .map(cell)
        .join(","),
    );
  }
  return new Response("\ufeff" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${slugify(g.event.name) || "event"}-guests.csv"`,
      "cache-control": "no-store",
    },
  });
}
