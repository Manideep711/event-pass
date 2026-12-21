import type { Ctx } from "@/lib/guard";
import type { EventRow } from "@/lib/orders";
import { db, slugify } from "@/lib/util";

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Add-to-calendar file for the event page's calendar button. */
export async function GET(req: Request, { params }: Ctx<{ slug: string }>) {
  const { slug } = await params;
  const e = await db().prepare("SELECT * FROM events WHERE slug=?").bind(slug).first<EventRow>();
  if (!e) return new Response("Not found", { status: 404 });
  const url = `${new URL(req.url).origin}/e/${e.slug}`;
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//EventPass//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${e.id}@eventpass`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(e.starts_at)}`,
    `DTEND:${stamp(e.ends_at ?? e.starts_at + 4 * 3600_000)}`, `SUMMARY:${esc(e.name)}`,
    `LOCATION:${esc([e.venue, e.city].filter(Boolean).join(", "))}`, `DESCRIPTION:${esc(url)}`, `URL:${url}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  return new Response(ics, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${slugify(e.name) || "event"}.ics"` },
  });
}
