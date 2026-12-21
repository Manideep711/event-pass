import { organiserGuard, type Ctx } from "@/lib/guard";
import { bad, db, istInputToEpoch, json, newId } from "@/lib/util";

export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const b = (await req.json()) as Record<string, any>;
  const name = String(b.name || "").trim();
  if (!name) return bad("Tier needs a name");
  const max = await db().prepare("SELECT COALESCE(MAX(sort),0)+1 AS s FROM tiers WHERE event_id=?").bind(id).first<{ s: number }>();
  await db()
    .prepare(`INSERT INTO tiers (id,event_id,name,description,price_paise,quantity,admits,max_per_order,sales_end_at,sort) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(newId(), id, name, String(b.description || ""), Math.max(0, Math.round((+b.price || 0) * 100)), Math.max(0, Math.floor(+b.quantity || 0)),
      Math.max(1, Math.floor(+b.admits || 1)), Math.max(1, Math.floor(+b.max_per_order || 10)), istInputToEpoch(b.sales_end_at || ""), max!.s)
    .run();
  return json({ ok: true });
}
