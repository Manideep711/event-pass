"use client";
import { useEffect, useMemo, useState } from "react";
import { PASS_COLORS, type PassColor } from "@/lib/passes";

type T = { id: string; name: string; description: string; price_paise: number; admits: number; max: number; left: number; state: string; ends: string | null; color: PassColor };
const rs = (p: number) => "₹" + (p / 100).toLocaleString("en-IN");

export default function BookingSheet({ slug, tiers, lowest, closedReason }: { slug: string; tiers: T[]; lowest: number | null; closedReason?: string }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"pick" | "details">("pick");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [f, setF] = useState({ name: "", phone: "", email: "" });
  const [guests, setGuests] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const total = tiers.reduce((s, t) => s + (qty[t.id] || 0) * t.price_paise, 0);
  const count = Object.values(qty).reduce((a, b) => a + b, 0);
  const bump = (t: T, d: number) => setQty({ ...qty, [t.id]: Math.max(0, Math.min(t.max, (qty[t.id] || 0) + d)) });
  // One row per person, in tier order — this is exactly how the server issues QRs.
  const heads = useMemo(() => {
    const rows: { tier: T; pos: number; size: number }[] = [];
    for (const t of tiers) for (let k = 0; k < (qty[t.id] || 0); k++) for (let p = 1; p <= t.admits; p++) rows.push({ tier: t, pos: p, size: t.admits });
    return rows;
  }, [tiers, qty]);
  useEffect(() => { document.body.style.overflow = open ? "hidden" : ""; }, [open]);

  async function checkout(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const names = heads.map((_, i) => (i === 0 ? guests[0] || f.name : guests[i] || ""));
    const r = await fetch(`/api/public/e/${slug}/order`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...f, guests: names, items: Object.entries(qty).filter(([, q]) => q > 0).map(([tier_id, q]) => ({ tier_id, qty: q })) }),
    });
    const d = (await r.json()) as any;
    if (!r.ok) {
      setErr(d.error || "Something went wrong");
      setBusy(false);
      if (r.status === 409) setTimeout(() => location.reload(), 2500);
      return;
    }
    location.href = `/o/${d.token}`;
  }

  return (
    <>
      {/* Sticky price bar */}
      <div className="light fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur-xl border-t border-line">
        <div className="mx-auto max-w-md lg:max-w-6xl px-5 lg:px-8 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] flex items-center gap-4">
          <div className="flex-1 lg:flex-none lg:ml-auto lg:text-right">
            <div className="text-xs text-muted">{closedReason ? "Bookings" : "Starting at"}</div>
            <div className="text-[20px] font-semibold">{closedReason ? "Closed" : lowest != null ? <>{rs(lowest)}<span className="text-sm text-muted font-normal"> / person</span></> : "Sold out"}</div>
          </div>
          <button className="btn btn-primary min-w-[150px]" disabled={!!closedReason || lowest == null} onClick={() => { setOpen(true); setStep("pick"); }}>Book pass</button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-40 flex items-end md:items-center md:justify-center md:p-6" role="dialog" aria-modal="true" aria-label="Book passes">
          <div className="absolute inset-0 bg-black/65" onClick={() => !busy && setOpen(false)} />
          <div className="light relative w-full max-w-md md:max-w-xl mx-auto rounded-t-[30px] md:rounded-[30px] bg-page max-h-[90dvh] md:max-h-[85dvh] flex flex-col pop shadow-2xl">
            <div className="px-5 pt-3">
              <div className="mx-auto w-10 h-1 rounded-full bg-line md:hidden" />
              <div className="flex items-center justify-between mt-4 md:mt-3">
                <h2 className="font-display text-[30px] leading-none">{step === "pick" ? "Choose passes" : "Who's coming?"}</h2>
                <button className="w-9 h-9 rounded-full bg-raised border border-line grid place-items-center text-muted" onClick={() => setOpen(false)} aria-label="Close">✕</button>
              </div>
            </div>

            <div className="overflow-y-auto px-5 pt-4 pb-4 grid gap-3">
              {step === "pick" &&
                tiers.map((t) => {
                  const off = t.state !== "on_sale";
                  const q = qty[t.id] || 0;
                  const P = PASS_COLORS[t.color];
                  return (
                    <div key={t.id} className={`tier p-4 ${off ? "opacity-45" : ""}`} data-active={q > 0}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex gap-3 min-w-0">
                          <span className="w-2.5 rounded-full shrink-0" style={{ background: P.paper, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)" }} aria-hidden />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[17px]">{t.name}</span>
                              {t.admits > 1 && <span className="chip !py-0.5">{t.admits} people</span>}
                            </div>
                            <div className="text-[18px] font-semibold mt-0.5">{rs(t.price_paise)}</div>
                            <div className={`text-xs mt-1 ${!off && t.left <= 10 ? "text-warn" : "text-muted"}`}>
                              {t.state === "sold_out" ? "Sold out" : t.state === "ended" ? "Sales ended" : t.state === "not_started" ? "Opens soon" : t.left <= 10 ? `Only ${t.left} left` : t.description || (t.ends ? `Until ${t.ends}` : "")}
                            </div>
                          </div>
                        </div>
                        {!off && (
                          <div className="stepper flex items-center gap-3 shrink-0">
                            <button type="button" aria-label={`Remove ${t.name}`} onClick={() => bump(t, -1)} disabled={!q}>−</button>
                            <span className="w-4 text-center font-semibold" data-testid={`qty-${t.name}`}>{q}</span>
                            <button type="button" aria-label={`Add ${t.name}`} onClick={() => bump(t, 1)} disabled={q >= t.max}>+</button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

              {step === "details" && (
                <form id="buyer" onSubmit={checkout} className="grid gap-3">
                  <div>
                    <label className="label" htmlFor="bn">Your full name</label>
                    <input id="bn" className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
                  </div>
                  <div className="grid grid-cols-[1.25fr_1fr] gap-3">
                    <div>
                      <label className="label" htmlFor="bp">WhatsApp number</label>
                      <input id="bp" className="input" type="tel" inputMode="numeric" autoComplete="tel" placeholder="98765 43210" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required />
                    </div>
                    <div>
                      <label className="label" htmlFor="be">Email <span className="opacity-60">(optional)</span></label>
                      <input id="be" className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
                    </div>
                  </div>
                  {heads.length > 1 && (
                    <div className="mt-2">
                      <div className="eyebrow">Name on each pass</div>
                      <p className="text-xs text-muted mt-1 mb-3">Everyone gets their own QR. Leave blank to fill in later at the door.</p>
                      <div className="grid gap-2">
                        {heads.map((h, i) => {
                          const P = PASS_COLORS[h.tier.color];
                          return (
                            <div key={i} className="flex items-center gap-3 rounded-2xl bg-surface border border-line pl-3 pr-1.5 py-1.5">
                              <span className="w-1.5 h-8 rounded-full shrink-0" style={{ background: P.paper, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)" }} aria-hidden />
                              <div className="w-[88px] shrink-0">
                                <div className="text-[12px] font-semibold leading-tight">{h.tier.name}</div>
                                <div className="text-[11px] text-muted">{h.size > 1 ? `Person ${h.pos} of ${h.size}` : `Pass ${i + 1}`}</div>
                              </div>
                              <input
                                className="input !min-h-[42px] !py-2 !bg-raised !border-transparent"
                                placeholder={i === 0 ? f.name || "You" : "Guest name"}
                                value={i === 0 ? guests[0] ?? f.name : guests[i] ?? ""}
                                onChange={(e) => { const g = [...guests]; g[i] = e.target.value; setGuests(g); }}
                                data-testid={`guest-${i}`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <button type="button" className="text-sm text-muted underline text-left mt-1" onClick={() => setStep("pick")}>← Change passes</button>
                </form>
              )}
              {err && <div className="text-warn font-medium text-sm">{err}</div>}
            </div>

            <div className="px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-line flex items-center gap-4">
              <div className="flex-1">
                <div className="text-xs text-muted">{count ? `${count} pass${count > 1 ? "es" : ""}${heads.length > count ? ` · ${heads.length} people` : ""}` : "Select passes"}</div>
                <div className="text-[20px] font-semibold">{rs(total)}</div>
              </div>
              {step === "pick" ? (
                <button className="btn btn-primary min-w-[150px]" disabled={!count} onClick={() => setStep("details")}>Continue</button>
              ) : (
                <button className="btn btn-primary min-w-[150px]" form="buyer" disabled={busy}>{busy ? "Holding passes…" : total ? "Proceed to pay" : "Get passes"}</button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
