import type { Ctx } from "@/lib/guard";
import { db } from "@/lib/util";

export async function GET(_req: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const p = await db().prepare("SELECT mime, data_b64 FROM posters WHERE id=?").bind(id).first<{ mime: string; data_b64: string }>();
  if (!p) return new Response("Not found", { status: 404 });
  const bin = Uint8Array.from(atob(p.data_b64), (c) => c.charCodeAt(0));
  // Poster ids change on every upload, so the URL is immutable.
  return new Response(bin, { headers: { "content-type": p.mime, "cache-control": "public, max-age=31536000, immutable" } });
}
