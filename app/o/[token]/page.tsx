import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Brand, Icon } from "@/components/Brand";
import type { PassData } from "@/components/Pass";
import { releaseExpired, type EventRow, type OrderRow } from "@/lib/orders";
import { getProvider } from "@/lib/payments";
import { passColor } from "@/lib/passes";
import { qrSvg } from "@/lib/qr";
import { db, fmtIst, inr } from "@/lib/util";
import { PaymentPanel, StatusPoller } from "./PaymentPanel";
import Wallet from "./Wallet";

export const metadata = { robots: { index: false } };

/** Sharp event photo on top, ivory sheet sliding over it — used for every not-yet-paid state. */
function SheetLayout({ event, code, children }: { event: EventRow; code: string; children: React.ReactNode }) {
  return (
    <main className="relative mx-auto max-w-md min-h-dvh flex flex-col lg:max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:py-8 lg:items-start">
      <div className="relative h-[34dvh] min-h-[230px] shrink-0 overflow-hidden lg:sticky lg:top-8 lg:h-[calc(100dvh-4rem)] lg:rounded-[28px] lg:shadow-2xl">
        {event.poster_id ? (
          <img src={`/api/posters/${event.poster_id}`} alt="" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className="absolute inset-0" style={{ background: "radial-gradient(90% 60% at 30% 20%, #4a3a26, #0c0b0a 70%)" }} />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/10 to-black/50" />
        <div className="relative px-5 pt-5 flex items-center justify-between">
          <span className="px-3 h-10 rounded-full grid place-items-center bg-black/45 backdrop-blur-md border border-white/15"><Brand small /></span>
          <span className="text-xs text-white/80 font-mono bg-black/40 rounded-full px-3 py-1.5">{code}</span>
        </div>
        <div className="absolute bottom-12 inset-x-5 lg:bottom-8 lg:inset-x-8">
          <div className="font-display text-[30px] lg:text-[48px] leading-[1.02] text-white text-balance">{event.name}</div>
          <div className="text-sm text-white/80 mt-1">{fmtIst(event.starts_at)}{event.venue ? ` · ${event.venue}` : ""}</div>
        </div>
      </div>
      <div className="light relative -mt-7 flex-1 rounded-t-[30px] bg-page px-5 pt-3 pb-[max(28px,env(safe-area-inset-bottom))] shadow-[0_-20px_40px_rgba(0,0,0,0.35)] pop lg:mt-0 lg:flex-none lg:rounded-[28px] lg:px-10 lg:py-10 lg:shadow-2xl">
        <div className="mx-auto w-10 h-1 rounded-full bg-line mb-5 lg:hidden" />
        {children}
      </div>
    </main>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let order = await db().prepare("SELECT * FROM orders WHERE token=?").bind(token).first<OrderRow>();
  if (!order) notFound();
  if (order!.status === "pending" && order!.expires_at < Date.now()) {
    await releaseExpired(order!.event_id);
    order = (await db().prepare("SELECT * FROM orders WHERE token=?").bind(token).first<OrderRow>())!;
  }
  const o = order!;
  const event = (await db().prepare("SELECT * FROM events WHERE id=?").bind(o.event_id).first<EventRow>())!;
  const items = (
    await db()
      .prepare("SELECT oi.qty, oi.price_paise, t.name FROM order_items oi JOIN tiers t ON t.id=oi.tier_id WHERE oi.order_id=? ORDER BY t.sort")
      .bind(o.id)
      .all<{ qty: number; price_paise: number; name: string }>()
  ).results;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") || (h.get("host")?.startsWith("localhost") ? "http" : "https")}://${h.get("host")}`;

  const summary = (
    <div className="rounded-2xl bg-surface border border-line p-4 text-sm">
      {items.map((it) => (
        <div key={it.name} className="flex justify-between py-0.5"><span className="text-muted">{it.qty} × {it.name}</span><span>{inr(it.qty * it.price_paise)}</span></div>
      ))}
      <div className="hairline my-2" />
      <div className="flex justify-between font-semibold"><span>Total</span><span>{inr(o.amount_paise)}</span></div>
    </div>
  );

  if (o.status === "pending") {
    const start = await getProvider(o.payment_provider).start(o, event);
    const qr = start.kind === "upi_intent" ? await qrSvg(start.upiUrl) : "";
    return (
      <SheetLayout event={event} code={o.code}>
        <PaymentPanel token={o.token} start={start} qr={qr} expiresAt={o.expires_at} code={o.code} summary={summary} />
      </SheetLayout>
    );
  }
  if (o.status === "submitted") {
    return (
      <SheetLayout event={event} code={o.code}>
        <div className="text-center pb-2">
          <div className="text-gold inline-block">{Icon.hourglass}</div>
          <h2 className="font-display text-[32px] leading-tight mt-2">Verifying your payment</h2>
          <p className="text-muted mt-2 text-[15px]">The organiser is matching UTR <span className="font-mono text-fg">{o.payment_ref}</span>. Your passes appear here the moment it's confirmed — keep this page open or bookmark it.</p>
          <div className="mt-5 text-left">{summary}</div>
          <StatusPoller token={o.token} until="paid" />
        </div>
      </SheetLayout>
    );
  }
  if (o.status !== "paid") {
    return (
      <SheetLayout event={event} code={o.code}>
        <div className="text-center">
          <h2 className="font-display text-[30px] leading-tight">{o.status !== "expired" ? "This booking was cancelled" : o.payment_ref ? "Passes sold out before you paid" : "Your hold timed out"}</h2>
          <p className="text-muted mt-2 text-[15px]">{o.status === "expired" && o.payment_ref ? <>We&apos;ve saved your payment reference <span className="font-mono text-fg">{o.payment_ref}</span> and the organiser can see it. Ask them for a refund and quote order code <span className="font-mono text-fg">{o.code}</span>. Typed it wrong? Enter it again below.</> : o.status === "expired" ? "Passes are held for a few minutes. If you already paid, enter the UPI transaction ID — we'll issue your passes if they're still available." : "The organiser couldn't find your payment. If that's wrong, contact them with your order code."}</p>
          {o.status === "expired" && getProvider(o.payment_provider).id === "upi" && <PaymentPanel token={o.token} start={null} qr="" expiresAt={0} code={o.code} lateOnly />}
          <a className="btn btn-ghost w-full mt-4" href={`/e/${event.slug}`}>Book again</a>
        </div>
      </SheetLayout>
    );
  }

  // Paid → wallet of passes
  const tickets = (
    await db()
      .prepare(
        `SELECT k.code, k.holder_name, k.checked_in_at, k.party_size, k.party_pos, t.name AS tier, t.color, t.sort
         FROM tickets k JOIN tiers t ON t.id=k.tier_id WHERE k.order_id=? AND k.status='valid' ORDER BY k.seq`,
      )
      .bind(o.id)
      .all<{ code: string; holder_name: string; checked_in_at: number | null; party_size: number; party_pos: number; tier: string; color: string | null; sort: number }>()
  ).results;
  const passes: PassData[] = await Promise.all(
    tickets.map(async (t) => ({
      code: t.code, tier: t.tier, color: passColor({ color: t.color, name: t.tier }), holder: t.holder_name, checked_in_at: t.checked_in_at,
      party_size: t.party_size, party_pos: t.party_pos, order: o.code, qr: await qrSvg(t.code),
      shareUrl: tickets.length > 1 ? `https://wa.me/?text=${encodeURIComponent(`Your pass for *${event.name}* (${t.tier})\n${origin}/t/${t.code}`)}` : undefined,
    })),
  );
  const shareAll = `My passes for *${event.name}*\n${fmtIst(event.starts_at)}${event.venue ? ` · ${event.venue}` : ""}\n${origin}/o/${o.token}`;
  const d = new Date(event.starts_at + 330 * 60000);
  return (
    <main className="mx-auto max-w-md lg:max-w-6xl px-5 lg:px-8 pb-16">
      <div className="pt-5 pb-2 flex items-center justify-between"><Brand small /><span className="text-xs text-muted font-mono">{o.code}</span></div>
      <div className="text-center mt-6">
        <div className="text-gold inline-block">{Icon.check}</div>
        <h1 className="font-display text-[40px] lg:text-[56px] leading-tight mt-1">You're in, {o.buyer_name.split(" ")[0]}.</h1>
        <p className="text-muted mt-1">{passes.length > 1 ? `${passes.length} passes — one QR per person. Send each friend theirs.` : "Show this QR at the entrance."}</p>
      </div>
      <div className="mt-7">
        <Wallet
          event={{
            name: event.name, posterId: event.poster_id, venue: [event.venue, event.city].filter(Boolean).join(", "),
            day: String(d.getUTCDate()).padStart(2, "0"), month: String(d.getUTCMonth() + 1).padStart(2, "0"),
            time: fmtIst(event.starts_at, { weekday: undefined, day: undefined, month: undefined }),
            date: fmtIst(event.starts_at, { hour: undefined, minute: undefined }),
          }}
          passes={passes}
        />
      </div>
      <div className="lg:max-w-md lg:mx-auto">
        <a className="btn btn-gold w-full mt-8" href={`https://wa.me/?text=${encodeURIComponent(shareAll)}`} target="_blank" data-testid="wa-share">
          <WaIcon /> Save all passes to WhatsApp
        </a>
        <div className="mt-6">{summary}</div>
      </div>
    </main>
  );
}

function WaIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4C2.7 15.6 2.2 13.8 2.2 12 2.2 6.6 6.6 2.2 12 2.2c2.6 0 5.1 1 6.9 2.9 1.8 1.8 2.9 4.3 2.9 6.9 0 5.4-4.4 9.8-9.8 9.8zM20.5 3.5C18.2 1.2 15.2 0 12 0 5.4 0 0 5.4 0 12c0 2.1.6 4.2 1.6 6L0 24l6.2-1.6c1.8 1 3.8 1.5 5.8 1.5 6.6 0 12-5.4 12-12 0-3.2-1.2-6.2-3.5-8.4z"/></svg>;
}

export const dynamic = "force-dynamic";
