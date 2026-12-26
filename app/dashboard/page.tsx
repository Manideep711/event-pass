import { Brand } from "@/components/Brand";
import { requireUser } from "@/lib/auth";
import { NEEDS_ORGANISER } from "@/lib/orders";
import { db, fmtIst, inr } from "@/lib/util";

export default async function Dashboard() {
  const user = await requireUser();
  const events = (
    await db()
      .prepare(
        `SELECT e.id, e.name, e.starts_at, e.venue, e.sales_open, e.slug, e.poster_id,
           (SELECT COUNT(*) FROM tickets k WHERE k.event_id=e.id AND k.status='valid') AS sold,
           (SELECT COALESCE(SUM(amount_paise),0) FROM orders o WHERE o.event_id=e.id AND o.status='paid') AS revenue,
           (SELECT COUNT(*) FROM orders o WHERE o.event_id=e.id AND ${NEEDS_ORGANISER}) AS to_verify
         FROM events e WHERE e.owner_id=? ORDER BY e.starts_at DESC`,
      )
      .bind(user.id)
      .all<any>()
  ).results;
  return (
    <main className="mx-auto max-w-md md:max-w-3xl lg:max-w-6xl px-5 lg:px-8 pb-16">
      <header className="flex items-center justify-between pt-5 pb-3">
        <Brand small />
        <a className="text-sm text-muted" href="/api/auth/logout">Log out</a>
      </header>
      <h1 className="font-display text-[40px] leading-none mt-6">
        Namaste{user.name ? `, ${user.name.split(" ")[0]}` : ""}
      </h1>
      <p className="text-muted">Your events</p>
      <a href="/dashboard/new" className="btn btn-primary w-full md:w-auto mt-5">+ New event</a>
      <div className="grid gap-3 md:gap-5 mt-5 md:grid-cols-2 lg:grid-cols-3">
        {events.length === 0 && (
          <div className="card p-6 text-center text-muted">No events yet. Your first one takes about two minutes.</div>
        )}
        {events.map((e) => (
          <a key={e.id} href={`/dashboard/e/${e.id}`} className="card overflow-hidden no-underline block">
            <div className="relative aspect-[16/9] bg-raised">
              {e.poster_id ? <img src={`/api/posters/${e.poster_id}`} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <div className="absolute inset-0" style={{ background: "radial-gradient(90% 80% at 30% 20%, #3a2f22, #15120f 70%)" }} />}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
              <span className="chip absolute top-3 left-3" style={e.sales_open ? { background: "#16130f", borderColor: "#3a3124" } : { background: "#1d1a17", color: "#948a7f", borderColor: "#2a2622" }}>{e.sales_open ? "On sale" : "Draft"}</span>
              {e.to_verify > 0 && <span className="chip absolute top-3 right-3" style={{ background: "#d4b47c", color: "#16130f", borderColor: "#d4b47c" }}>{e.to_verify} to verify</span>}
              <div className="absolute bottom-3 inset-x-4">
                <div className="font-display text-[26px] leading-[1.05] text-white">{e.name}</div>
                <div className="text-xs text-white/75 mt-1">{fmtIst(e.starts_at)}{e.venue ? ` · ${e.venue}` : ""}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-line">
              <div className="px-4 py-3"><div className="eyebrow !text-[10px]">Passes sold</div><div className="font-semibold mt-0.5">{e.sold}</div></div>
              <div className="px-4 py-3"><div className="eyebrow !text-[10px]">Collected</div><div className="font-semibold mt-0.5">{inr(e.revenue)}</div></div>
            </div>
          </a>
        ))}
      </div>
    </main>
  );
}

export const dynamic = "force-dynamic";
