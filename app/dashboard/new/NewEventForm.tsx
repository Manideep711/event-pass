"use client";
import { useState } from "react";

const PRESETS = [
  { preset: "early", name: "Early bird", price: 799, quantity: 50, on: true },
  { preset: "stag", name: "Stag", price: 1199, quantity: 100, on: true },
  { preset: "couple", name: "Couple", price: 1999, quantity: 60, on: true },
  { preset: "vip", name: "VIP", price: 3499, quantity: 20, on: false },
];

export default function NewEventForm() {
  const [f, setF] = useState({ name: "", starts_at: "", venue: "", city: "", description: "", upi_vpa: "", upi_payee: "", organiser_name: "", organiser_phone: "", age_note: "" });
  const [tiers, setTiers] = useState(PRESETS);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...f, tiers: tiers.filter((t) => t.on) }),
    });
    const d = (await r.json()) as any;
    if (!r.ok) {
      setErr(d.error || "Something went wrong");
      setBusy(false);
      return;
    }
    location.href = `/dashboard/e/${d.id}`;
  }

  return (
    <form onSubmit={submit} className="grid gap-4 mt-5">
      <div className="card p-4 grid gap-3">
        <div>
          <label className="label" htmlFor="name">Event name</label>
          <input id="name" className="input" placeholder="NYE 2027 at Moonlight Farms" value={f.name} onChange={set("name")} required />
        </div>
        <div>
          <label className="label" htmlFor="starts_at">Date &amp; time (IST)</label>
          <input id="starts_at" className="input" type="datetime-local" value={f.starts_at} onChange={set("starts_at")} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="venue">Venue</label>
            <input id="venue" className="input" placeholder="Moonlight Farms" value={f.venue} onChange={set("venue")} />
          </div>
          <div>
            <label className="label" htmlFor="city">City</label>
            <input id="city" className="input" placeholder="Hyderabad" value={f.city} onChange={set("city")} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="description">About the event</label>
          <textarea id="description" className="textarea" placeholder="DJ, bonfire, unlimited starters…" value={f.description} onChange={set("description")} />
        </div>
      </div>

      <div className="card p-4 grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="organiser_name">Organiser name</label>
            <input id="organiser_name" className="input" placeholder="Moonlight Farms" value={f.organiser_name} onChange={set("organiser_name")} />
          </div>
          <div>
            <label className="label" htmlFor="organiser_phone">Contact number</label>
            <input id="organiser_phone" className="input" inputMode="tel" placeholder="98765 43210" value={f.organiser_phone} onChange={set("organiser_phone")} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="age_note">Age limit</label>
          <input id="age_note" className="input" placeholder="21+ or All ages" value={f.age_note} onChange={set("age_note")} />
        </div>
      </div>

      <div className="card p-4">
        <div className="font-semibold text-fg">Ticket types</div>
        <p className="text-sm text-muted mb-3">Tick the ones you need. You can edit or add more later.</p>
        <div className="grid gap-2">
          {tiers.map((t, i) => (
            <div key={t.preset} className={`rounded-2xl border p-3 ${t.on ? "border-gold/60 bg-raised" : "border-line opacity-50"}`}>
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={t.on} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} />
                {t.name} {t.preset === "couple" && <span className="text-xs text-muted font-medium">(2 people · 2 QRs)</span>}
              </label>
              {t.on && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <label className="text-xs text-muted">Price ₹
                    <input className="input mt-1" inputMode="numeric" value={t.price} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, price: +e.target.value || 0 } : x)))} />
                  </label>
                  <label className="text-xs text-muted">How many
                    <input className="input mt-1" inputMode="numeric" value={t.quantity} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, quantity: +e.target.value || 0 } : x)))} />
                  </label>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card p-4 grid gap-3">
        <div className="font-semibold text-fg">Where should money go?</div>
        <div>
          <label className="label" htmlFor="upi_vpa">Your UPI ID</label>
          <input id="upi_vpa" className="input" placeholder="yourname@okhdfcbank" value={f.upi_vpa} onChange={set("upi_vpa")} autoCapitalize="none" />
        </div>
        <div>
          <label className="label" htmlFor="upi_payee">Name on UPI</label>
          <input id="upi_payee" className="input" placeholder="As shown in GPay / PhonePe" value={f.upi_payee} onChange={set("upi_payee")} />
        </div>
      </div>

      {err && <div className="text-warn font-semibold">{err}</div>}
      <button className="btn btn-primary" disabled={busy}>{busy ? "Creating…" : "Create event"}</button>
    </form>
  );
}
