import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Brand, Icon } from "@/components/Brand";
import { releaseExpired, salesState, tierState, type EventRow, type TierRow } from "@/lib/orders";
import { db, fmtIst } from "@/lib/util";
import BookingSheet from "./BookingSheet";
import HeroActions from "./HeroActions";
import { passColor } from "@/lib/passes";

async function load(slug: string) {
  const event = await db().prepare("SELECT * FROM events WHERE slug=?").bind(slug).first<EventRow>();
  if (!event) return null;
  await releaseExpired(event.id);
  const tiers = (await db().prepare("SELECT * FROM tiers WHERE event_id=? AND active=1 ORDER BY sort, rowid").bind(event.id).all<TierRow>()).results;
  return { event, tiers };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const d = await load(slug);
  if (!d) return { title: "Event not found" };
  const desc = `${fmtIst(d.event.starts_at)}${d.event.venue ? " · " + d.event.venue : ""} — passes on EventPass`;
  return {
    title: `${d.event.name} · Passes`,
    description: desc,
    openGraph: { title: d.event.name, description: desc, images: d.event.poster_id ? [`/api/posters/${d.event.poster_id}`] : [] },
  };
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await load(slug);
  if (!d) notFound();
  const { event, tiers } = d!;
  const sale = salesState(event);
  const now = Date.now();
  const onSale = tiers.filter((t) => tierState(t, now) === "on_sale");
  const lowest = onSale.length ? onSale.reduce((m, t) => Math.min(m, t.price_paise), Infinity) : null;
  const date = fmtIst(event.starts_at, { weekday: "long", day: "numeric", month: "long", hour: undefined, minute: undefined });
  const time = fmtIst(event.starts_at, { weekday: undefined, day: undefined, month: undefined });
  const hours = event.ends_at ? Math.round(((event.ends_at - event.starts_at) / 3600_000) * 2) / 2 : null;
  const going = (await db().prepare("SELECT COUNT(*) AS n FROM tickets WHERE event_id=? AND status='valid'").bind(event.id).first<{ n: number }>())!.n;
  const recent = going >= 5
    ? (await db().prepare("SELECT holder_name FROM tickets WHERE event_id=? AND status='valid' AND holder_name NOT LIKE 'Guest of%' ORDER BY created_at DESC LIMIT 4").bind(event.id).all<{ holder_name: string }>()).results
    : [];
  const orgPhone = event.organiser_phone.replace(/\D/g, "");
  const waPhone = orgPhone.length === 10 ? "91" + orgPhone : orgPhone;
  const facts = [
    ["Entry", time],
    hours ? ["Duration", `${hours} hrs`] : ["Date", fmtIst(event.starts_at, { weekday: undefined, hour: undefined, minute: undefined })],
    ["Age", event.age_note || "All ages"],
  ];
  return (
    <main className="mx-auto max-w-md lg:max-w-6xl lg:px-8 lg:pt-8 lg:pb-32 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10 lg:items-start">
      {/* Hero — full-bleed on phones, a sticky framed poster on wide screens */}
      <div className="relative lg:sticky lg:top-8 lg:rounded-[28px] lg:overflow-hidden lg:shadow-2xl">
        {event.poster_id ? (
          <img src={`/api/posters/${event.poster_id}`} alt={`${event.name} poster`} className="w-full aspect-[4/5] object-cover sticky top-0 lg:static lg:max-h-[calc(100dvh-4rem)]" />
        ) : (
          <div className="w-full aspect-[4/3]" style={{ background: "radial-gradient(120% 90% at 30% 10%, #3a2f22 0%, #15120f 55%, #0c0b0a 100%)" }} />
        )}
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/50 to-transparent" />
        <div className="absolute top-4 inset-x-5 flex items-center justify-between">
          <span className="px-3 h-11 rounded-full grid place-items-center bg-black/45 backdrop-blur-md border border-white/15"><Brand small /></span>
          <HeroActions slug={event.slug} name={event.name} />
        </div>
      </div>

      {/* Sheet overlapping the hero */}
      <section className="light relative -mt-10 rounded-t-[30px] bg-page px-5 pt-3 pb-36 min-h-[60dvh] shadow-[0_-20px_40px_rgba(0,0,0,0.35)] lg:mt-0 lg:rounded-[28px] lg:px-10 lg:pt-10 lg:pb-10 lg:min-h-0 lg:shadow-2xl">
        <div className="mx-auto w-10 h-1 rounded-full bg-line mb-5 lg:hidden" />
        <div className="eyebrow">{[event.city, event.organiser_name ? `by ${event.organiser_name}` : ""].filter(Boolean).join(" · ") || "Live event"}</div>
        <h1 className="font-display text-[42px] lg:text-[60px] leading-[1.0] mt-2 text-balance">{event.name}</h1>
        <div className="mt-4 grid gap-3 text-[15px]">
          <div className="flex gap-3 items-center"><span className="text-gold">{Icon.calendar}</span><span className="font-medium">{date}</span></div>
          {(event.venue || event.city) && (
            <div className="flex gap-3 items-center">
              <span className="text-gold">{Icon.pin}</span>
              <span className="flex-1 font-medium">{[event.venue, event.city].filter(Boolean).join(", ")}</span>
              <a className="text-sm text-gold shrink-0" target="_blank" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([event.venue, event.city].filter(Boolean).join(", "))}`}>Directions</a>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 mt-5">
          {facts.map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-raised px-3 py-3 text-center">
              <div className="eyebrow !text-[10px]">{k}</div>
              <div className="font-semibold mt-1 text-[15px]">{v}</div>
            </div>
          ))}
        </div>

        {going >= 5 && (
          <div className="flex items-center gap-3 mt-5">
            <div className="flex -space-x-2">
              {recent.map((r, i) => (
                <span key={i} className="w-8 h-8 rounded-full grid place-items-center text-[12px] font-semibold border-2 border-page" style={{ background: ["#d9bd86", "#c98e7e", "#a7b9a3", "#9fb0c6"][i % 4], color: "#16130f" }}>
                  {r.holder_name.trim()[0]?.toUpperCase()}
                </span>
              ))}
            </div>
            <span className="text-sm text-muted"><span className="text-fg font-semibold">{going}</span> people are going</span>
          </div>
        )}

        {event.description && (
          <>
            <div className="hairline my-6" />
            <div className="eyebrow mb-2">About</div>
            <p className="text-[15px] text-fg/80 leading-relaxed whitespace-pre-line">{event.description}</p>
          </>
        )}

        {event.organiser_name && (
          <>
            <div className="hairline my-6" />
            <div className="eyebrow mb-3">Organiser</div>
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-full grid place-items-center font-display text-[20px] text-ink" style={{ background: "#16130f", color: "#d4b47c" }}>{event.organiser_name.trim()[0]?.toUpperCase()}</span>
              <div className="flex-1 min-w-0"><div className="font-semibold truncate">{event.organiser_name}</div><div className="text-xs text-muted">Hosting this event</div></div>
              {orgPhone && (
                <>
                  <a className="w-11 h-11 rounded-full grid place-items-center bg-raised" href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi! Question about ${event.name}`)}`} target="_blank" aria-label="WhatsApp organiser">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" /></svg>
                  </a>
                  <a className="w-11 h-11 rounded-full grid place-items-center bg-raised" href={`tel:${orgPhone}`} aria-label="Call organiser">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>
                  </a>
                </>
              )}
            </div>
          </>
        )}
      </section>

      <BookingSheet
        slug={event.slug}
        lowest={Number.isFinite(lowest as number) ? lowest : null}
        closedReason={sale.open ? undefined : sale.reason}
        tiers={tiers.map((t) => ({
          id: t.id, name: t.name, description: t.description, price_paise: t.price_paise, admits: t.admits,
          max: Math.min(t.max_per_order, t.quantity - t.reserved), left: t.quantity - t.reserved, state: tierState(t, now),
          ends: t.sales_end_at ? fmtIst(t.sales_end_at) : null, color: passColor(t),
        }))}
      />
    </main>
  );
}

export const dynamic = "force-dynamic";
