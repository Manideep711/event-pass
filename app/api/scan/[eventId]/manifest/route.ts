import { scanGuard, type Ctx } from "@/lib/guard";
import { db, json } from "@/lib/util";

/** Everything the gate phone needs to keep working if the network drops. */
export async function GET(req: Request, { params }: Ctx<{ eventId: string }>) {
  const { eventId } = await params;
  const ev = await scanGuard(req, eventId);
  if (ev instanceof Response) return ev;
  const rows = (
    await db()
      .prepare(
        `SELECT k.code AS c, k.holder_name AS n, t.name || CASE WHEN k.party_size > 1 THEN ' · ' || k.party_pos || '/' || k.party_size ELSE '' END AS t, k.admits AS a, k.checked_in_at AS u, k.status AS s
         FROM tickets k JOIN tiers t ON t.id=k.tier_id WHERE k.event_id=?`,
      )
      .bind(eventId)
      .all()
  ).results;
  return json({ event: { id: ev.id, name: ev.name, starts_at: ev.starts_at }, tickets: rows, at: Date.now() }, 200, { "cache-control": "no-store" });
}
