"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PASS_COLORS, passColor, type PassColor } from "@/lib/passes";

type Tier = {
  id: string; name: string; description: string; price_paise: number; quantity: number; reserved: number;
  admits: number; max_per_order: number; active: number; sales_end_at_input: string; color: string | null;
};
type Ev = {
  id: string; slug: string; name: string; starts_at_input: string; venue: string; city: string; description: string;
  poster_id: string | null; sales_open: number; sales_close_at_input: string; upi_vpa: string; upi_payee: string;
  auto_confirm: number; scan_key: string;
  organiser_name: string; organiser_phone: string; age_note: string; ends_at_input: string;
};
type Stats = {
  tiers: { id: string; name: string; price_paise: number; quantity: number; reserved: number; sold: number; revenue: number; checked_in: number; admits: number }[];
  totals: { tickets: number; heads: number; checked_in: number; heads_in: number; revenue: number; to_verify: number; holding: number };
  at: number;
};

const inr = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const api = async (url: string, method = "GET", body?: unknown) => {
  const r = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const d = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
  return d;
};

export default function EventManager({ id }: { id: string }) {
  const [tab, setTab] = useState<"live" | "guests" | "setup" | "share">("live");
  const [ev, setEv] = useState<Ev | null>(null);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [toast, setToast] = useState("");
  const load = useCallback(async () => {
    const d = await api(`/api/events/${id}`);
    setEv(d.event);
    setTiers(d.tiers);
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2600); };

  if (!ev) return <div className="card p-6 mt-6 text-muted">Loading…</div>;
  const origin = typeof location !== "undefined" ? location.origin : "";
  const publicUrl = `${origin}/e/${ev.slug}`;
  return (
    <div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h1 className="font-display text-[34px] leading-[1.05]">{ev.name}</h1>
        <span className="chip shrink-0 mt-1" style={ev.sales_open ? {} : { background: "#1d1a17", color: "#948a7f", borderColor: "#2a2622" }}>{ev.sales_open ? "On sale" : "Draft"}</span>
      </div>
      <nav className="sticky top-0 z-10 -mx-5 px-5 lg:-mx-8 lg:px-8 py-3 mt-2 bg-page/85 backdrop-blur flex gap-2 md:max-w-xl md:mx-0 md:px-0">
        {(["live", "guests", "setup", "share"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`btn btn-sm flex-1 ${tab === t ? "btn-primary" : "btn-ghost"}`}>
            {{ live: "Live", guests: "Guests", setup: "Setup", share: "Share" }[t]}
          </button>
        ))}
      </nav>
      {tab === "live" && <Live id={id} flash={flash} />}
      {tab === "guests" && <Guests id={id} />}
      {tab === "setup" && <Setup ev={ev} tiers={tiers} reload={load} flash={flash} />}
      {tab === "share" && <Share ev={ev} publicUrl={publicUrl} origin={origin} reload={load} flash={flash} />}
      {toast && <div className="fixed left-1/2 -translate-x-1/2 bottom-6 bg-fg text-page px-4 py-3 rounded-2xl shadow-xl pop text-sm font-semibold z-50">{toast}</div>}
    </div>
  );
}

function Live({ id, flash }: { id: string; flash: (m: string) => void }) {
  const [s, setS] = useState<Stats | null>(null);
  const [pending, setPending] = useState<any[]>([]);
  const refresh = useCallback(async () => {
    const [a, b] = await Promise.all([api(`/api/events/${id}/stats`), api(`/api/events/${id}/orders`)]);
    setS(a);
    setPending(b.orders);
  }, [id]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [refresh]);
  async function act(orderId: string, action: "confirm" | "reject", late = false) {
    try {
      await api(`/api/events/${id}/orders/${orderId}`, "POST", { action });
      flash(action === "confirm" ? "Confirmed — tickets sent to buyer's link" : late ? "Closed — removed from this list" : "Rejected — seats released");
      refresh();
    } catch (e) { flash((e as Error).message); }
  }
  if (!s) return <div className="card p-6 text-muted">Loading…</div>;
  const T = s.totals;
  const pct = T.tickets ? Math.round((T.checked_in / T.tickets) * 100) : 0;
  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:gap-5 lg:items-start">
      <div className="grid gap-3 lg:gap-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="card p-4">
          <div className="eyebrow">Collected</div>
          <div className="text-[28px] font-semibold mt-1 tracking-tight">{inr(T.revenue)}</div>
        </div>
        <div className="card p-4">
          <div className="eyebrow">Passes sold</div>
          <div className="text-[28px] font-semibold mt-1 tracking-tight">{T.tickets}</div>
          <div className="text-xs text-muted">{T.heads} people</div>
        </div>
      </div>
      <div className="card p-4">
        <div className="flex items-baseline justify-between">
          <div className="eyebrow">At the entrance</div>
          <div className="text-xs text-muted flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full bg-leaf animate-pulse" /> live</div>
        </div>
        <div className="text-[28px] font-semibold mt-1 tracking-tight text-leaf">{T.checked_in}<span className="text-muted text-base font-medium"> / {T.tickets} checked in</span></div>
        <div className="h-1.5 rounded-full bg-raised mt-4 overflow-hidden"><div className="h-full bg-leaf rounded-full transition-all" style={{ width: `${pct}%` }} /></div>
        <div className="text-xs text-muted mt-1">{T.heads_in} of {T.heads} people inside</div>
      </div>

      {pending.length > 0 && (
        <div className="card p-4" style={{ borderColor: "#d4b47c" }}>
          <div className="font-semibold text-gold">Check these payments ({pending.length})</div>
          <p className="text-xs text-muted mb-2">Match the UTR with your UPI app's history, then confirm.</p>
          <div className="grid gap-2">
            {pending.map((o) => (
              <div key={o.id} className="rounded-2xl bg-raised p-3">
                <div className="flex justify-between font-semibold"><span>{o.buyer_name}</span><span>{inr(o.amount_paise)}</span></div>
                <div className="text-xs text-muted">{o.items} · {o.phone}</div>
                <div className="text-sm mt-1">UTR <b className="font-mono tracking-wide">{o.payment_ref}</b> <span className="text-xs text-muted">· {o.code}</span></div>
                {o.status === "expired" ? (
                  <>
                    <div className="text-sm text-warn font-semibold mt-1">Paid late, passes were sold out. Check your UPI app and refund, or add seats and issue the passes.</div>
                    <div className="flex gap-2 mt-2">
                      <button className="btn btn-sm btn-primary flex-1" onClick={() => act(o.id, "reject", true)}>Refunded / not received</button>
                      <button className="btn btn-sm btn-ghost" onClick={() => act(o.id, "confirm")}>Issue passes</button>
                    </div>
                  </>
                ) : (
                  <div className="flex gap-2 mt-2">
                    <button className="btn btn-sm btn-primary flex-1" onClick={() => act(o.id, "confirm")}>Received ✓</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => act(o.id, "reject")}>Not received</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      </div>
      <div className="card p-4">
        <div className="font-semibold text-fg mb-2">By ticket type</div>
        <div className="grid gap-3">
          {s.tiers.map((t) => (
            <div key={t.id}>
              <div className="flex justify-between text-sm"><span className="font-semibold">{t.name} <span className="text-muted font-normal">{inr(t.price_paise)}</span></span><span><b>{t.sold}</b>/{t.quantity}</span></div>
              <div className="h-1.5 rounded-full bg-raised mt-2 overflow-hidden flex">
                <div className="h-full bg-gold" style={{ width: `${t.quantity ? (t.sold / t.quantity) * 100 : 0}%` }} />
                <div className="h-full bg-gold/35" style={{ width: `${t.quantity ? ((t.reserved - t.sold) / t.quantity) * 100 : 0}%` }} />
              </div>
              <div className="text-xs text-muted mt-0.5">{inr(t.revenue)} · {t.checked_in} checked in{t.reserved > t.sold ? ` · ${t.reserved - t.sold} on hold` : ""}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Guests({ id }: { id: string }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => setRows((await api(`/api/events/${id}/guests?q=${encodeURIComponent(q)}`)).guests), 250);
    return () => clearTimeout(t);
  }, [id, q]);
  return (
    <div className="grid gap-3">
      <div className="flex gap-2">
        <input className="input md:max-w-md" placeholder="Search name, phone, ticket or UTR…" value={q} onChange={(e) => setQ(e.target.value)} />
        <a className="btn btn-gold shrink-0" href={`/api/events/${id}/export`}>CSV</a>
      </div>
      {rows?.length === 0 && <div className="card p-5 text-muted text-center">No guests {q ? "match" : "yet"}.</div>}
      <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
        {rows?.map((g) => (
          <div key={g.code} className="card px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold truncate">{g.holder_name} <span className="text-xs text-muted font-normal">· {g.tier}{g.admits > 1 ? ` ×${g.admits}` : ""}</span></div>
              <div className="text-xs text-muted font-mono">{g.code} · {g.phone}</div>
            </div>
            {g.checked_in_at ? <span className="chip shrink-0" style={{ background: "#16271d", color: "#7fcf9e", borderColor: "#24412f" }}>In ✓</span> : <span className="chip shrink-0" style={{ background: "#1d1a17", color: "#948a7f", borderColor: "#2a2622" }}>Not yet</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Setup({ ev, tiers, reload, flash }: { ev: Ev; tiers: Tier[]; reload: () => Promise<void>; flash: (m: string) => void }) {
  const [f, setF] = useState({
    name: ev.name, starts_at: ev.starts_at_input, venue: ev.venue, city: ev.city, description: ev.description,
    upi_vpa: ev.upi_vpa, upi_payee: ev.upi_payee, auto_confirm: !!ev.auto_confirm, sales_close_at: ev.sales_close_at_input,
    organiser_name: ev.organiser_name, organiser_phone: ev.organiser_phone, age_note: ev.age_note, ends_at: ev.ends_at_input,
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const save = async (extra: Record<string, unknown> = {}) => {
    setBusy(true);
    try { await api(`/api/events/${ev.id}`, "PATCH", { ...f, ...extra }); await reload(); flash("Saved"); }
    catch (e) { flash((e as Error).message); }
    setBusy(false);
  };
  async function uploadPoster(file: File) {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL("image/jpeg", 0.82);
    try { await api(`/api/events/${ev.id}/poster`, "POST", { dataUrl }); await reload(); flash("Poster updated"); }
    catch (e) { flash((e as Error).message); }
  }
  const field = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label">{label}</label>
      <input className="input" value={f[k] as string} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} />
    </div>
  );
  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:gap-5 lg:items-start">
      <div className="grid gap-3 lg:gap-5">
      <div className="card p-4 flex items-center justify-between gap-3">
        <div>
          <div className="font-semibold text-fg">{ev.sales_open ? "Sales are open" : "Sales are closed"}</div>
          <div className="text-xs text-muted">{ev.sales_open ? "Anyone with the link can buy." : "Open sales when tiers and UPI are ready."}</div>
        </div>
        <button className={`btn btn-sm ${ev.sales_open ? "btn-ghost" : "btn-gold"}`} disabled={busy} onClick={() => save({ sales_open: !ev.sales_open })}>
          {ev.sales_open ? "Pause sales" : "Open sales"}
        </button>
      </div>

      <div className="card p-4 grid gap-3">
        <div className="font-semibold text-fg">Poster</div>
        {ev.poster_id ? <img src={`/api/posters/${ev.poster_id}`} alt="" className="rounded-2xl w-full" /> : <div className="rounded-2xl bg-raised h-32 grid place-items-center text-muted text-sm">No poster yet</div>}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && uploadPoster(e.target.files[0])} />
        <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>{ev.poster_id ? "Change poster" : "Upload poster"}</button>
      </div>

      <div className="card p-4 grid gap-3">
        <div className="font-semibold text-fg">Details</div>
        {field("name", "Event name")}
        {field("starts_at", "Date & time (IST)", { type: "datetime-local" })}
        <div className="grid grid-cols-2 gap-3">{field("venue", "Venue")}{field("city", "City")}</div>
        <div>
          <label className="label">About</label>
          <textarea className="textarea" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </div>
        {field("ends_at", "Ends at (optional — shows duration)", { type: "datetime-local" })}
        <div className="grid grid-cols-2 gap-3">{field("age_note", "Age limit", { placeholder: "21+ / All ages" })}{field("sales_close_at", "Stop sales at", { type: "datetime-local" })}</div>
      </div>

      <div className="card p-4 grid gap-3">
        <div className="font-semibold text-fg">Organiser contact</div>
        <p className="text-xs text-muted -mt-2">Shown on the event page with WhatsApp and call buttons.</p>
        <div className="grid grid-cols-2 gap-3">{field("organiser_name", "Name")}{field("organiser_phone", "Phone", { inputMode: "tel", placeholder: "98765 43210" })}</div>
      </div>

      <div className="card p-4 grid gap-3">
        <div className="font-semibold text-fg">Payments · UPI</div>
        {field("upi_vpa", "UPI ID", { autoCapitalize: "none", placeholder: "name@okhdfcbank" })}
        {field("upi_payee", "Name on UPI")}
        <label className="flex gap-3 items-start text-sm">
          <input type="checkbox" className="mt-1" checked={f.auto_confirm} onChange={(e) => setF({ ...f, auto_confirm: e.target.checked })} />
          <span><b>Issue tickets instantly when a buyer submits a UTR.</b><br /><span className="text-muted">Faster for buyers, but you won't check each payment first. Leave off for big-ticket events.</span></span>
        </label>
        {f.auto_confirm && (
          <div className="rounded-xl border px-3 py-2 text-xs" style={{ background: "#2a2114", borderColor: "#6e4e1f", color: "#f3c978" }}>
            Warning: Any valid-looking 10–22 character UTR will immediately issue paid QR tickets without bank verification. Only enable this for trusted or low-value events.
          </div>
        )}
        <div className="text-xs text-muted">Razorpay (auto-verified card/UPI) is coming next.</div>
      </div>
      <button className="btn btn-primary" disabled={busy} onClick={() => save()}>Save details</button>
      </div>

      <TierEditor evId={ev.id} tiers={tiers} reload={reload} flash={flash} />
    </div>
  );
}

function TierEditor({ evId, tiers, reload, flash }: { evId: string; tiers: Tier[]; reload: () => Promise<void>; flash: (m: string) => void }) {
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [adding, setAdding] = useState({ name: "", price: "", quantity: "", admits: "1" });
  const d = (t: Tier) => draft[t.id] ?? { name: t.name, price: t.price_paise / 100, quantity: t.quantity, admits: t.admits, max_per_order: t.max_per_order, sales_end_at: t.sales_end_at_input, description: t.description, color: passColor(t) };
  const upd = (t: Tier, k: string, v: unknown) => setDraft({ ...draft, [t.id]: { ...d(t), [k]: v } });
  async function save(t: Tier) {
    try { await api(`/api/events/${evId}/tiers/${t.id}`, "PATCH", d(t)); setDraft({ ...draft, [t.id]: undefined }); await reload(); flash(`${t.name} saved`); }
    catch (e) { flash((e as Error).message); }
  }
  async function toggle(t: Tier) { await api(`/api/events/${evId}/tiers/${t.id}`, "PATCH", { active: !t.active }); await reload(); }
  async function add() {
    try { await api(`/api/events/${evId}/tiers`, "POST", adding); setAdding({ name: "", price: "", quantity: "", admits: "1" }); await reload(); flash("Tier added"); }
    catch (e) { flash((e as Error).message); }
  }
  return (
    <div className="card p-4 grid gap-3">
      <div className="font-semibold text-fg">Ticket tiers</div>
      {tiers.map((t) => {
        const v = d(t);
        return (
          <div key={t.id} className={`rounded-2xl border border-line p-3 grid gap-2 ${t.active ? "" : "opacity-50"}`}>
            <div className="flex gap-2 items-center">
              <input className="input font-bold" value={v.name} onChange={(e) => upd(t, "name", e.target.value)} />
              <button className="btn btn-sm btn-ghost" onClick={() => toggle(t)}>{t.active ? "Hide" : "Show"}</button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs text-muted">Price ₹<input className="input mt-1" inputMode="numeric" value={v.price} onChange={(e) => upd(t, "price", e.target.value)} /></label>
              <label className="text-xs text-muted">Limit<input className="input mt-1" inputMode="numeric" value={v.quantity} onChange={(e) => upd(t, "quantity", e.target.value)} /></label>
              <label className="text-xs text-muted">Admits<input className="input mt-1" inputMode="numeric" value={v.admits} onChange={(e) => upd(t, "admits", e.target.value)} /></label>
            </div>
            <div>
              <div className="text-xs text-muted mb-1.5">Pass colour</div>
              <div className="flex gap-2">
                {(Object.keys(PASS_COLORS) as PassColor[]).map((c) => (
                  <button key={c} type="button" title={PASS_COLORS[c].label} aria-label={`${PASS_COLORS[c].label} pass`} onClick={() => upd(t, "color", c)}
                    className="w-8 h-8 rounded-full transition" style={{ background: PASS_COLORS[c].paper, outline: v.color === c ? "2px solid #d4b47c" : "1px solid #3a342d", outlineOffset: 2 }} />
                ))}
              </div>
            </div>
            <label className="text-xs text-muted">Stop selling this tier at (e.g. early bird ends)
              <input className="input mt-1" type="datetime-local" value={v.sales_end_at || ""} onChange={(e) => upd(t, "sales_end_at", e.target.value)} />
            </label>
            <div className="flex justify-between items-center">
              <span className="text-xs text-muted">{t.reserved} sold or held</span>
              {draft[t.id] && <button className="btn btn-sm btn-primary" onClick={() => save(t)}>Save</button>}
            </div>
          </div>
        );
      })}
      <div className="rounded-2xl border-2 border-dashed border-line p-3 grid gap-2">
        <input className="input" placeholder="New tier, e.g. Group of 4" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
        <div className="grid grid-cols-3 gap-2">
          <input className="input" placeholder="₹" inputMode="numeric" value={adding.price} onChange={(e) => setAdding({ ...adding, price: e.target.value })} />
          <input className="input" placeholder="Limit" inputMode="numeric" value={adding.quantity} onChange={(e) => setAdding({ ...adding, quantity: e.target.value })} />
          <input className="input" placeholder="Admits" inputMode="numeric" value={adding.admits} onChange={(e) => setAdding({ ...adding, admits: e.target.value })} />
        </div>
        <button className="btn btn-gold btn-sm" onClick={add} disabled={!adding.name}>Add tier</button>
      </div>
    </div>
  );
}

function Share({ ev, publicUrl, origin, reload, flash }: { ev: Ev; publicUrl: string; origin: string; reload: () => Promise<void>; flash: (m: string) => void }) {
  const scanUrl = `${origin}/scan/${ev.id}?k=${ev.scan_key}`;
  const copy = async (s: string, m: string) => { await navigator.clipboard?.writeText(s).catch(() => {}); flash(m); };
  const wa = (t: string) => `https://wa.me/?text=${encodeURIComponent(t)}`;
  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:gap-5 lg:items-start">
      <div className="card p-4 grid gap-2">
        <div className="font-semibold text-fg">Ticket link</div>
        <div className="font-mono text-sm break-all bg-raised rounded-xl p-3">{publicUrl}</div>
        <div className="flex gap-2">
          <a className="btn btn-gold flex-1" href={wa(`🎉 ${ev.name}\nGrab your passes here 👉 ${publicUrl}`)} target="_blank">Share on WhatsApp</a>
          <button className="btn btn-ghost" onClick={() => copy(publicUrl, "Link copied")}>Copy</button>
        </div>
        <a className="text-sm text-muted underline" href={publicUrl} target="_blank">Open public page</a>
      </div>
      <div className="card p-4 grid gap-2">
        <div className="font-semibold text-fg">Gate scanner for staff</div>
        <p className="text-sm text-muted">Anyone with this link can check guests in — no login needed. Send it only to your gate team. Reset it if it leaks.</p>
        <div className="font-mono text-xs break-all bg-raised rounded-xl p-3">{scanUrl}</div>
        <div className="flex gap-2">
          <a className="btn btn-primary flex-1" href={scanUrl} target="_blank">Open scanner</a>
          <a className="btn btn-ghost" href={wa(`Gate scanner for ${ev.name}: ${scanUrl}`)} target="_blank">Send</a>
        </div>
        <button className="text-sm text-warn underline text-left" onClick={async () => { if (confirm("Reset the scanner link? Old links will stop working.")) { await api(`/api/events/${ev.id}`, "PATCH", { rotate_scan_key: true }); await reload(); flash("Scanner link reset"); } }}>Reset scanner link</button>
      </div>
    </div>
  );
}
