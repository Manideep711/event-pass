import { scanGuard, type Ctx } from "@/lib/guard";
import { db, json, normalizeTicketCode } from "@/lib/util";

type Item = { code: string; at?: number; offline?: boolean };
type Result = { code: string; result: "ok" | "used" | "invalid" | "void"; name?: string; tier?: string; admits?: number; used_at?: number | null; used_by?: string | null };

/**
 * Check-in is a single conditional UPDATE: only a valid ticket that has never
 * been checked in can flip. Two gates scanning the same QR at the same instant
 * → exactly one gets "ok", the other gets "used".
 * Accepts { code } or { batch: [...] } (offline queue sync).
 */
export async function POST(req: Request, { params }: Ctx<{ eventId: string }>) {
  const { eventId } = await params;
  const ev = await scanGuard(req, eventId);
  if (ev instanceof Response) return ev;
  const body = (await req.json()) as Item & { batch?: Item[]; device?: string };
  const device = String(body.device || "gate").slice(0, 40);
  const items: Item[] = body.batch ?? [{ code: body.code, at: body.at, offline: body.offline }];
  const results: Result[] = [];
  for (const it of items.slice(0, 500)) {
    const code = normalizeTicketCode(String(it.code || ""));
    const at = it.at && it.at <= Date.now() + 60_000 ? it.at : Date.now();
    const upd = await db()
      .prepare(`UPDATE tickets SET checked_in_at=?, checked_in_by=? WHERE code=? AND event_id=? AND status='valid' AND checked_in_at IS NULL`)
      .bind(at, device, code, eventId)
      .run();
    const t = await db()
      .prepare(`SELECT k.holder_name, k.admits, k.status, k.checked_in_at, k.checked_in_by, t.name || CASE WHEN k.party_size > 1 THEN ' · ' || k.party_pos || '/' || k.party_size ELSE '' END AS tier FROM tickets k JOIN tiers t ON t.id=k.tier_id WHERE k.code=? AND k.event_id=?`)
      .bind(code, eventId)
      .first<any>();
    let r: Result;
    if (upd.meta.changes) r = { code, result: "ok", name: t.holder_name, tier: t.tier, admits: t.admits, used_at: at };
    else if (!t) r = { code, result: "invalid" };
    else if (t.status !== "valid") r = { code, result: "void", name: t.holder_name, tier: t.tier };
    else r = { code, result: "used", name: t.holder_name, tier: t.tier, admits: t.admits, used_at: t.checked_in_at, used_by: t.checked_in_by };
    results.push(r);
    await db()
      .prepare("INSERT INTO scan_log (event_id,code,result,device,offline,at) VALUES (?,?,?,?,?,?)")
      .bind(eventId, code, r.result, device, it.offline ? 1 : 0, Date.now())
      .run();
  }
  return json(body.batch ? { results } : results[0]);
}
