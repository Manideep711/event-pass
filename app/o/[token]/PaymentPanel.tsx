"use client";
import { useEffect, useState } from "react";
import type { PaymentStart } from "@/lib/payments";

export function StatusPoller({ token, until }: { token: string; until: string }) {
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch(`/api/public/o/${token}`, { cache: "no-store" }).catch(() => null);
      const d = (await r?.json().catch(() => null)) as any;
      if (d && (d.status === until || d.status === "cancelled")) location.reload();
    }, 5000);
    return () => clearInterval(t);
  }, [token, until]);
  return <div className="text-xs text-muted mt-3">Checking every few seconds…</div>;
}

export function PaymentPanel({ token, start, qr, expiresAt, code, lateOnly = false, summary }: { token: string; start: PaymentStart | null; qr: string; expiresAt: number; code: string; lateOnly?: boolean; summary?: React.ReactNode }) {
  const [left, setLeft] = useState(() => Math.max(0, expiresAt - Date.now()));
  const [utr, setUtr] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [isMobile, setIsMobile] = useState(true);
  useEffect(() => {
    setIsMobile(/Android|iPhone|iPad/i.test(navigator.userAgent));
    if (lateOnly) return;
    const t = setInterval(() => {
      const l = Math.max(0, expiresAt - Date.now());
      setLeft(l);
      if (l === 0) location.reload();
    }, 1000);
    return () => clearInterval(t);
  }, [expiresAt, lateOnly]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch(`/api/public/o/${token}/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utr }) });
    const d = (await r.json()) as any;
    if (!r.ok) { setErr(d.error); setBusy(false); return; }
    location.reload();
  }

  const utrForm = (
    <form onSubmit={submit} className="grid gap-2 mt-4 text-left">
      <label className="label" htmlFor="utr">After paying, enter the UPI transaction ID</label>
      <input id="utr" className="input font-mono tracking-wider" inputMode="numeric" placeholder="12-digit number, e.g. 412345678901" value={utr} onChange={(e) => setUtr(e.target.value)} required />
      <div className="text-xs text-muted">GPay: tap the payment → "UPI transaction ID". PhonePe: "UTR". Paytm: "UPI Ref No."</div>
      {err && <div className="text-warn font-semibold text-sm">{err}</div>}
      <button className="btn btn-gold" disabled={busy || utr.length < 10}>{busy ? "Submitting…" : "Confirm payment"}</button>
    </form>
  );
  if (lateOnly) return utrForm;
  if (!start || start.kind !== "upi_intent") return null;

  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  const rupees = (start.amount_paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return (
    <div className="text-center">
      <div className="chip">Held for you · {mm}:{String(ss).padStart(2, "0")}</div>
      <h2 className="font-display text-[40px] leading-none mt-4">Pay ₹{rupees}</h2>
      <p className="text-sm text-muted mt-2">via UPI to <span className="text-fg font-medium">{start.payee}</span> · <span className="font-mono">{start.vpa}</span></p>
      {summary && <div className="mt-5 text-left">{summary}</div>}
      {isMobile && <a className="btn btn-primary w-full mt-5" href={start.upiUrl} data-testid="upi-pay">Pay with any UPI app</a>}
      <details className="mt-4 group" open={!isMobile}>
        <summary className="text-sm text-muted cursor-pointer list-none">{isMobile ? "Paying from another phone? Show QR" : "Scan with any UPI app"}</summary>
        <div className="mx-auto w-44 rounded-2xl overflow-hidden bg-white p-2 mt-3 border border-line" dangerouslySetInnerHTML={{ __html: qr }} />
      </details>
      <div className="text-xs text-muted mt-3">Reference <span className="font-mono text-fg">{code}</span> is added to the payment note.</div>
      <div className="hairline my-5" />
      {utrForm}
    </div>
  );
}
