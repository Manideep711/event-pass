import type { Ctx } from "@/lib/guard";
import { releaseExpired, type OrderRow } from "@/lib/orders";
import { db, json } from "@/lib/util";

export async function GET(_req: Request, { params }: Ctx<{ token: string }>) {
  const { token } = await params;
  let o = await db().prepare("SELECT id,event_id,status,expires_at FROM orders WHERE token=?").bind(token).first<Pick<OrderRow, "id" | "event_id" | "status" | "expires_at">>();
  if (!o) return json({ error: "not found" }, 404);
  if (o.status === "pending" && o.expires_at < Date.now()) {
    await releaseExpired(o.event_id);
    o = (await db().prepare("SELECT id,event_id,status,expires_at FROM orders WHERE token=?").bind(token).first<any>())!;
  }
  return json({ status: o!.status, expires_at: o!.expires_at }, 200, { "cache-control": "no-store" });
}
