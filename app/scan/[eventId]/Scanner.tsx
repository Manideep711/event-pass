"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

type MT = { c: string; n: string; t: string; a: number; u: number | null; s: string };
type Manifest = { event: { id: string; name: string; starts_at: number }; tickets: MT[]; at: number };
type QueueItem = { code: string; at: number };
type Verdict = { kind: "ok" | "used" | "invalid" | "void"; offline?: boolean; name?: string; tier?: string; admits?: number; usedAt?: number | null; usedBy?: string | null; code: string };

const normalize = (raw: string) => {
  let s = raw.trim().toUpperCase();
  const m = s.match(/EP-?[2-9A-Z]{4}-?[2-9A-Z]{4}-?[2-9A-Z]{4}/);
  if (m) s = m[0];
  s = s.replace(/[^0-9A-Z]/g, "").replace(/^EP/, "");
  return s.length === 12 ? `EP-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}` : raw.trim().toUpperCase();
};
const time = (ms?: number | null) => (ms ? new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");

function beep(ok: boolean) {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = ok ? 880 : 220; o.type = ok ? "sine" : "square";
    g.gain.setValueAtTime(0.2, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (ok ? 0.18 : 0.45));
    o.start(); o.stop(ctx.currentTime + (ok ? 0.2 : 0.5));
    navigator.vibrate?.(ok ? 80 : [120, 60, 120]);
  } catch {}
}

export default function Scanner({ eventId }: { eventId: string }) {
  const [key, setKey] = useState("");
  const [device, setDevice] = useState("Gate 1");
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [online, setOnline] = useState(true);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [manual, setManual] = useState("");
  const [camErr, setCamErr] = useState("");
  const [authErr, setAuthErr] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastScan = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const busy = useRef(false);
  const LS = `ep_scan_${eventId}`;

  // Boot: key from URL, cached manifest + queue from storage.
  useEffect(() => {
    const k = new URLSearchParams(location.search).get("k") || "";
    setKey(k);
    try {
      const saved = JSON.parse(localStorage.getItem(LS) || "null");
      if (saved?.manifest) setManifest(saved.manifest);
      if (saved?.queue) setQueue(saved.queue);
      setDevice(localStorage.getItem("ep_device") || "Gate 1");
    } catch {}
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener("online", on); addEventListener("offline", off);
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, [LS]);

  const persist = useCallback((m: Manifest | null, q: QueueItem[]) => {
    try { localStorage.setItem(LS, JSON.stringify({ manifest: m, queue: q })); } catch {}
  }, [LS]);

  const fetchWithTimeout = (url: string, init: RequestInit = {}, ms = 4000) => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
    return fetch(url, { ...init, signal: c.signal, cache: "no-store" }).finally(() => clearTimeout(t));
  };

  const refreshManifest = useCallback(async () => {
    if (!key) return;
    try {
      const r = await fetchWithTimeout(`/api/scan/${eventId}/manifest?k=${encodeURIComponent(key)}`, {}, 8000);
      if (r.status === 403) { setAuthErr("This scanner link is invalid or was reset. Ask the organiser for the new link."); return; }
      const m = (await r.json()) as Manifest;
      setOnline(true);
      setManifest((prev) => {
        // Keep local offline check-ins that the server hasn't seen yet.
        setQueue((q) => {
          const pending = new Set(q.map((x) => x.code));
          const merged = { ...m, tickets: m.tickets.map((t) => (pending.has(t.c) && !t.u ? { ...t, u: q.find((x) => x.code === t.c)!.at } : t)) };
          persist(merged, q);
          return q;
        });
        return m;
      });
    } catch { setOnline(false); }
  }, [eventId, key, persist]);

  const syncQueue = useCallback(async () => {
    if (!key || !queue.length) return;
    try {
      const r = await fetchWithTimeout(`/api/scan/${eventId}/checkin?k=${encodeURIComponent(key)}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ device, batch: queue.map((q) => ({ ...q, offline: true })) }),
      }, 10000);
      if (!r.ok) return;
      setQueue([]);
      persist(manifest, []);
      setOnline(true);
      refreshManifest();
    } catch { setOnline(false); }
  }, [eventId, key, queue, device, manifest, persist, refreshManifest]);

  useEffect(() => { if (key) refreshManifest(); }, [key, refreshManifest]);
  useEffect(() => {
    const t = setInterval(() => { syncQueue(); refreshManifest(); }, 30000);
    return () => clearInterval(t);
  }, [syncQueue, refreshManifest]);
  useEffect(() => { if (online && queue.length) syncQueue(); }, [online]); // eslint-disable-line

  const show = (v: Verdict) => {
    setVerdict(v);
    beep(v.kind === "ok");
    setTimeout(() => setVerdict((cur) => (cur === v ? null : cur)), v.kind === "ok" ? 2200 : 3500);
  };

  const checkOffline = (code: string): Verdict => {
    const t = manifest?.tickets.find((x) => x.c === code);
    if (!t) return { kind: "invalid", offline: true, code };
    if (t.s !== "valid") return { kind: "void", offline: true, code, name: t.n, tier: t.t };
    if (t.u) return { kind: "used", offline: true, code, name: t.n, tier: t.t, admits: t.a, usedAt: t.u };
    const at = Date.now();
    const m = { ...manifest!, tickets: manifest!.tickets.map((x) => (x.c === code ? { ...x, u: at } : x)) };
    const q = [...queue, { code, at }];
    setManifest(m); setQueue(q); persist(m, q);
    return { kind: "ok", offline: true, code, name: t.n, tier: t.t, admits: t.a };
  };

  const handle = useCallback(async (raw: string) => {
    const code = normalize(raw);
    const now = Date.now();
    if (busy.current || (code === lastScan.current.code && now - lastScan.current.at < 3000)) return;
    busy.current = true;
    lastScan.current = { code, at: now };
    try {
      const r = await fetchWithTimeout(`/api/scan/${eventId}/checkin?k=${encodeURIComponent(key)}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, device }),
      });
      if (r.status === 403) { setAuthErr("This scanner link was reset by the organiser."); return; }
      const d = (await r.json()) as any;
      setOnline(true);
      show({ kind: d.result, code, name: d.name, tier: d.tier, admits: d.admits, usedAt: d.used_at, usedBy: d.used_by });
      if (manifest && d.result !== "invalid") {
        const m = { ...manifest, tickets: manifest.tickets.map((x) => (x.c === code ? { ...x, u: x.u || d.used_at || Date.now() } : x)) };
        setManifest(m); persist(m, queue);
      }
    } catch {
      setOnline(false);
      show(checkOffline(code));
    } finally {
      busy.current = false;
    }
  }, [eventId, key, device, manifest, queue, persist]); // eslint-disable-line

  // Camera loop
  useEffect(() => {
    if (!key || authErr) return;
    let stream: MediaStream | null = null; let raf = 0; let stopped = false; let last = 0;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        const v = videoRef.current!; v.srcObject = stream; await v.play();
        const detector = "BarcodeDetector" in window ? new (window as any).BarcodeDetector({ formats: ["qr_code"] }) : null;
        const tick = async (ts: number) => {
          if (stopped) return;
          if (ts - last > 180 && v.readyState >= 2) {
            last = ts;
            let text: string | null = null;
            if (detector) {
              try { const r = await detector.detect(v); text = r[0]?.rawValue ?? null; } catch {}
            }
            if (!text) {
              const c = canvasRef.current!; const w = 480; const h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
              c.width = w; c.height = h;
              const ctx = c.getContext("2d", { willReadFrequently: true })!;
              ctx.drawImage(v, 0, 0, w, h);
              const img = ctx.getImageData(0, 0, w, h);
              text = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" })?.data ?? null;
            }
            if (text) handle(text);
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        setCamErr("Camera blocked. Allow camera access, or type ticket codes below.");
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [key, authErr, handle]);

  const total = manifest?.tickets.filter((t) => t.s === "valid").length ?? 0;
  const inside = manifest?.tickets.filter((t) => t.s === "valid" && t.u).length ?? 0;
  const V = verdict;
  const palette = !V ? null : V.kind === "ok" ? { bg: "#17693f", icon: "✓", title: "Valid — let them in" } : V.kind === "used" ? { bg: "#b3261e", icon: "✕", title: "Already used" } : V.kind === "void" ? { bg: "#b3261e", icon: "✕", title: "Cancelled ticket" } : { bg: "#3a3a3a", icon: "?", title: "Not a valid ticket" };

  return (
    <main className="min-h-dvh w-full max-w-md mx-auto bg-page text-fg flex flex-col">
      <header className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="eyebrow !text-gold">Gate scanner</div>
          <div className="font-display text-[22px] leading-tight truncate">{manifest?.event.name ?? "Loading…"}</div>
        </div>
        <div className="text-right shrink-0">
          <div className={`text-xs font-bold ${online ? "text-leaf" : "text-gold"}`} data-testid="net">{online ? "● Online" : "● Offline mode"}</div>
          <button className="text-xs underline opacity-70" onClick={() => { const d = prompt("Name this device", device); if (d) { setDevice(d); localStorage.setItem("ep_device", d); } }}>{device}</button>
        </div>
      </header>

      {authErr ? (
        <div className="m-4 rounded-2xl bg-surface border border-line p-5">{authErr}</div>
      ) : (
        <>
          <div className="relative mx-4 rounded-3xl overflow-hidden bg-black aspect-square">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <canvas ref={canvasRef} hidden />
            {!camErr && <div className="absolute inset-[16%] border-2 border-gold/70 rounded-3xl pointer-events-none" />}
            {camErr && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm">{camErr}</div>}
            {V && palette && (
              <div className="absolute inset-0 z-10 grid place-items-center text-center p-6 pop" style={{ background: palette.bg }} data-testid="verdict" data-kind={V.kind} onClick={() => setVerdict(null)}>
                <div>
                  <div className="text-6xl font-light leading-none">{palette.icon}</div>
                  <div className="font-display text-[38px] leading-none mt-3">{palette.title}</div>
                  {V.name && <div className="text-xl font-bold mt-3">{V.name}</div>}
                  {V.tier && <div className="text-lg opacity-90">{V.tier}{V.admits && V.admits > 1 ? ` · admit ${V.admits}` : ""}</div>}
                  {V.kind === "used" && V.usedAt && <div className="mt-2 text-base opacity-90">Checked in at {time(V.usedAt)}{V.usedBy ? ` · ${V.usedBy}` : ""}</div>}
                  {V.offline && <div className="mt-3 text-xs bg-black/25 rounded-full px-3 py-1 inline-block">{V.kind === "ok" ? "checked offline · will sync" : V.kind === "invalid" ? "offline · not in this phone's guest list" : "checked offline"}</div>}
                  <div className="mt-2 font-mono text-xs opacity-70">{V.code}</div>
                </div>
              </div>
            )}
          </div>

          <form className="mx-4 mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { lastScan.current = { code: "", at: 0 }; handle(manual); setManual(""); } }}>
            <input className="input !bg-surface border border-line !text-fg !border-[#4a2a33] font-mono uppercase" placeholder="Type code: EP-XXXX-XXXX-XXXX" value={manual} onChange={(e) => setManual(e.target.value)} data-testid="manual" />
            <button className="btn btn-primary shrink-0">Check</button>
          </form>

          <div className="mx-4 mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-surface border border-line p-3"><div className="text-2xl font-semibold" data-testid="inside">{inside}</div><div className="text-xs opacity-70">inside</div></div>
            <div className="rounded-2xl bg-surface border border-line p-3"><div className="text-2xl font-semibold">{total}</div><div className="text-xs opacity-70">tickets</div></div>
            <div className="rounded-2xl bg-surface border border-line p-3"><div className={`text-2xl font-semibold ${queue.length ? "text-gold" : ""}`} data-testid="queue">{queue.length}</div><div className="text-xs opacity-70">to sync</div></div>
          </div>
          <p className="mx-4 my-4 text-xs opacity-60">
            Guest list saved on this phone{manifest ? ` · updated ${time(manifest.at)}` : ""}. If the network drops, scanning keeps working and syncs when you're back online.
          </p>
        </>
      )}
    </main>
  );
}
