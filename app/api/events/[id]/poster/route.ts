import { organiserGuard, type Ctx } from "@/lib/guard";
import { bad, db, json, newId } from "@/lib/util";

/** Body: { dataUrl: "data:image/jpeg;base64,..." } — the browser resizes to ≤1200px first. */
export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const g = await organiserGuard(req, id);
  if (g instanceof Response) return g;
  const cl = Number(req.headers.get("content-length") || 0);
  if (cl > 2_000_000) return bad("Poster is too large even after resizing (max ~1 MB)");
  const { dataUrl } = (await req.json()) as { dataUrl?: string };
  const m = (dataUrl || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return bad("Upload a JPG, PNG or WebP image");
  if (m[2].length > 1_400_000) return bad("Poster is too large even after resizing (max ~1 MB)");
  const pid = newId();
  await db().batch([
    db().prepare("INSERT INTO posters (id,mime,data_b64,created_at) VALUES (?,?,?,?)").bind(pid, m[1], m[2], Date.now()),
    db().prepare("UPDATE events SET poster_id=? WHERE id=?").bind(pid, id),
  ]);
  if (g.event.poster_id) await db().prepare("DELETE FROM posters WHERE id=?").bind(g.event.poster_id).run();
  return json({ poster_id: pid });
}
