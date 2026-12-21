import { organiserGuard, type Ctx } from "@/lib/guard";
import { db, json } from "@/lib/util";

export async function GET(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const rows = (
    await db()
      .prepare(
        `SELECT k.code, k.holder_name, k.admits, k.checked_in_at, k.status, t.name AS tier, o.phone, o.email, o.code AS order_code
         FROM tickets k JOIN tiers t ON t.id=k.tier_id JOIN orders o ON o.id=k.order_id
         WHERE k.event_id=?1 AND (?2 = '' OR k.holder_name LIKE ?3 OR o.phone LIKE ?3 OR k.code LIKE ?3 OR o.code LIKE ?3 OR o.email LIKE ?3)
         ORDER BY k.holder_name, k.seq LIMIT 200`,
      )
      .bind(id, q, like)
      .all()
  ).results;
  return json({ guests: rows }, 200, { "cache-control": "no-store" });
}
