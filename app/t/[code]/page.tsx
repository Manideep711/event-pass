import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { Pass } from "@/components/Pass";
import { passColor } from "@/lib/passes";
import { qrSvg } from "@/lib/qr";
import { db, fmtIst, normalizeTicketCode } from "@/lib/util";

export const metadata = { robots: { index: false } };

export default async function SinglePass({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await db()
    .prepare(
      `SELECT k.code, k.checked_in_at, k.holder_name, k.status, k.party_size, k.party_pos, t.name AS tier, t.color,
              e.name AS ev, e.starts_at, e.venue, e.city, e.poster_id
       FROM tickets k JOIN tiers t ON t.id=k.tier_id JOIN events e ON e.id=k.event_id WHERE k.code=?`,
    )
    .bind(normalizeTicketCode(decodeURIComponent(code)))
    .first<any>();
  if (!t || t.status !== "valid") notFound();
  const d = new Date(t.starts_at + 330 * 60000);
  return (
    <main className="mx-auto max-w-md px-5 pb-16">
      <div className="pt-5 pb-2"><Brand small /></div>
      <div className="mt-4">
        <Pass
          event={{
            name: t.ev, posterId: t.poster_id, venue: [t.venue, t.city].filter(Boolean).join(", "),
            day: String(d.getUTCDate()).padStart(2, "0"), month: String(d.getUTCMonth() + 1).padStart(2, "0"),
            time: fmtIst(t.starts_at, { weekday: undefined, day: undefined, month: undefined }), date: fmtIst(t.starts_at),
          }}
          pass={{
            code: t.code, tier: t.tier, color: passColor({ color: t.color, name: t.tier }), holder: t.holder_name,
            checked_in_at: t.checked_in_at, party_size: t.party_size, party_pos: t.party_pos, qr: await qrSvg(t.code),
          }}
        />
      </div>
      <p className="text-center text-sm text-muted mt-5">Turn your screen brightness up at the entrance.</p>
    </main>
  );
}

export const dynamic = "force-dynamic";
