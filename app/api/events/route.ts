import { userFromRequest } from "@/lib/auth";
import { bad, db, istInputToEpoch, json, newId, randomCode, slugify, urlToken } from "@/lib/util";

const PRESETS: Record<string, { name: string; description: string; admits: number }> = {
  early: { name: "Early bird", description: "Limited — first come, first served", admits: 1 },
  stag: { name: "Stag", description: "Single entry", admits: 1 },
  couple: { name: "Couple", description: "Entry for two", admits: 2 },
  vip: { name: "VIP", description: "Priority entry + perks", admits: 1 },
};

export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return bad("Please log in", 401);
  const b = (await req.json()) as {
    name?: string; starts_at?: string; venue?: string; city?: string; description?: string;
    upi_vpa?: string; upi_payee?: string; organiser_name?: string; organiser_phone?: string; age_note?: string;
    tiers?: { preset: string; price: number; quantity: number }[];
  };
  const name = (b.name || "").trim();
  const starts = istInputToEpoch(b.starts_at || "");
  if (name.length < 3) return bad("Give your event a name");
  if (!starts) return bad("Pick the event date and time");
  const id = newId();
  const slug = `${slugify(name) || "event"}-${randomCode(4).toLowerCase()}`;
  const now = Date.now();
  const stmts = [
    db()
      .prepare(
        `INSERT INTO events (id,owner_id,slug,name,starts_at,venue,city,description,upi_vpa,upi_payee,scan_key,created_at,organiser_name,organiser_phone,age_note)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(id, user.id, slug, name, starts, (b.venue || "").trim(), (b.city || "").trim(), (b.description || "").trim(),
        (b.upi_vpa || "").trim(), (b.upi_payee || "").trim(), urlToken(20), now,
        (b.organiser_name || user.name || "").trim().slice(0, 60), (b.organiser_phone || "").replace(/[^\d+]/g, "").slice(0, 15), (b.age_note || "").trim().slice(0, 20)),
  ];
  (b.tiers || []).forEach((t, i) => {
    const p = PRESETS[t.preset];
    if (!p) return;
    stmts.push(
      db()
        .prepare(`INSERT INTO tiers (id,event_id,name,description,price_paise,quantity,admits,sort) VALUES (?,?,?,?,?,?,?,?)`)
        .bind(newId(), id, p.name, p.description, Math.max(0, Math.round((+t.price || 0) * 100)), Math.max(0, Math.floor(+t.quantity || 0)), p.admits, i),
    );
  });
  await db().batch(stmts);
  return json({ id, slug });
}
