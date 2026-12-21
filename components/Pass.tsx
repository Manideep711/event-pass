import { PASS_COLORS, type PassColor } from "@/lib/passes";

export type PassData = {
  code: string;
  tier: string;
  color: PassColor;
  holder: string;
  checked_in_at: number | null;
  party_size: number;
  party_pos: number;
  order?: string;
  qr: string; // SVG markup
  shareUrl?: string;
};
export type PassEvent = { name: string; day: string; month: string; time: string; date: string; venue: string; posterId: string | null };

function Brackets({ color }: { color: string }) {
  const c = { position: "absolute" as const, width: 22, height: 22, borderColor: color };
  return (
    <>
      <span style={{ ...c, top: -8, left: -8, borderTop: "2px solid", borderLeft: "2px solid", borderTopLeftRadius: 8 }} />
      <span style={{ ...c, top: -8, right: -8, borderTop: "2px solid", borderRight: "2px solid", borderTopRightRadius: 8 }} />
      <span style={{ ...c, bottom: -8, left: -8, borderBottom: "2px solid", borderLeft: "2px solid", borderBottomLeftRadius: 8 }} />
      <span style={{ ...c, bottom: -8, right: -8, borderBottom: "2px solid", borderRight: "2px solid", borderBottomRightRadius: 8 }} />
    </>
  );
}

/** Full pass: poster, date rule, title, boarding-pass strip, perforation, QR with scan brackets. */
export function Pass({ event, pass, index, total }: { event: PassEvent; pass: PassData; index?: number; total?: number }) {
  const P = PASS_COLORS[pass.color];
  const accent = "accent" in P ? P.accent : P.ink;
  const tierLabel = pass.party_size > 1 ? `${pass.tier} · ${pass.party_pos}/${pass.party_size}` : pass.tier;
  return (
    <div className="ticket" style={{ background: P.paper, color: P.ink, ["--cut" as any]: "63%" }} data-testid="ticket" data-color={pass.color}>
      <div className="p-3 pb-0">
        <div className="relative rounded-[16px] overflow-hidden aspect-[16/10]" style={{ background: "#0c0b0a" }}>
          {event.posterId && <img src={`/api/posters/${event.posterId}`} alt="" className="w-full h-full object-cover" />}
          <span className="absolute top-3 left-3 text-[10px] font-semibold uppercase tracking-[0.2em] px-2.5 py-1 rounded-full" style={{ background: P.paper, color: P.ink }}>
            {pass.tier}
          </span>
          {total && total > 1 ? (
            <span className="absolute top-3 right-3 text-[10px] font-semibold px-2.5 py-1 rounded-full bg-black/55 text-white">{index} / {total}</span>
          ) : null}
        </div>
      </div>
      <div className="px-6 pt-4">
        <div className="flex items-center gap-3 font-display text-[22px]" style={{ color: P.ink }}>
          <span>{event.day}<span style={{ color: P.soft }}>.</span>{event.month}</span>
          <span className="flex-1 h-px" style={{ background: P.ink, opacity: 0.5 }} />
          <span>{event.time}</span>
        </div>
        <div className="font-display text-[30px] leading-[1.02] mt-2 uppercase tracking-[0.01em] text-center">{event.name}</div>
        {event.venue && <div className="text-center text-[12px] mt-1.5" style={{ color: P.soft }}>{event.venue}</div>}
        <div className="grid grid-cols-3 gap-2 mt-4 rounded-[14px] px-3 py-2.5" style={{ background: "rgba(0,0,0,0.09)" }}>
          {[["Entry", event.time], ["Pass", tierLabel], ["Guest", pass.holder]].map(([k, v]) => (
            <div key={k} className="min-w-0">
              <div className="text-[9.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: P.soft }}>{k}</div>
              <div className="text-[13px] font-semibold truncate mt-0.5">{v}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="mx-6 mt-5" style={{ borderTop: `2px dotted ${P.line}` }} />
      <div className="px-6 pt-6 pb-5">
        <div className="relative mx-auto w-[184px]">
          <Brackets color={accent} />
          <div className={`rounded-[10px] overflow-hidden bg-white p-1.5 ${pass.checked_in_at ? "opacity-25" : ""}`} dangerouslySetInnerHTML={{ __html: pass.qr }} />
          {pass.checked_in_at && (
            <div className="absolute inset-0 grid place-items-center">
              <span className="rounded-full bg-[#16130f] text-[#f6f1e7] text-sm font-semibold px-4 py-2">Checked in</span>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between mt-5 text-[11px]" style={{ color: P.soft }}>
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-[0.16em]"><span className="w-1.5 h-1.5 rounded-full" style={{ background: P.ink }} />Pass</span>
          <span className="font-mono text-[13px] tracking-[0.1em]" style={{ color: P.ink }} data-testid="ticket-code">{pass.code}</span>
        </div>
        {pass.shareUrl && (
          <a className="mt-4 flex items-center justify-center rounded-full min-h-[42px] text-sm font-semibold no-underline" style={{ border: `1px solid ${P.line}`, color: P.ink }} href={pass.shareUrl} target="_blank">
            Send to {pass.holder.startsWith("Guest of") ? "a friend" : pass.holder.split(" ")[0]} on WhatsApp
          </a>
        )}
      </div>
    </div>
  );
}

/** Collapsed stub for the wallet stack — the visible top edge of a pass behind the open one. */
export function PassStub({ pass, index, total }: { pass: PassData; index: number; total: number }) {
  const P = PASS_COLORS[pass.color];
  return (
    <div className="rounded-[22px] px-5 pt-4 pb-7 flex items-center justify-between" style={{ background: P.paper, color: P.ink, boxShadow: "0 -10px 30px rgba(0,0,0,0.45)" }}>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: P.soft }}>
          {pass.tier}{pass.party_size > 1 ? ` · ${pass.party_pos}/${pass.party_size}` : ""}
        </div>
        <div className="font-semibold text-[16px] truncate">{pass.holder}</div>
      </div>
      <div className="text-[11px] font-semibold shrink-0" style={{ color: P.soft }}>{pass.checked_in_at ? "Checked in" : `${index} / ${total}`}</div>
    </div>
  );
}
