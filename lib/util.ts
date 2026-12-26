import { env } from "cloudflare:workers";

export type Env = {
  DB: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  DEV_LOGIN?: string;
};

export function getEnv(): Env {
  return env as unknown as Env;
}
export function db(): D1Database {
  return getEnv().DB;
}

// No 0/O/1/I/L — easy to read aloud at the gate or type by hand.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export function randomCode(len: number, alphabet = ALPHABET): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = "";
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}
export function newId(): string {
  return crypto.randomUUID();
}
export function urlToken(len = 24): string {
  return randomCode(len, "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789");
}
/** Ticket code printed under the QR: EP-XXXX-XXXX-XXXX (~59 bits). */
export function ticketCode(): string {
  const c = randomCode(12);
  return `EP-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}
export function normalizeTicketCode(raw: string): string {
  let s = raw.trim().toUpperCase();
  const m = s.match(/EP-?[2-9A-Z]{4}-?[2-9A-Z]{4}-?[2-9A-Z]{4}/);
  if (m) s = m[0];
  s = s.replace(/[^0-9A-Z]/g, "");
  if (s.startsWith("EP")) s = s.slice(2);
  if (s.length !== 12) return raw.trim().toUpperCase();
  return `EP-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

// ---- money & time (IST) ----
export function inr(paise: number): string {
  const r = paise / 100;
  return "₹" + r.toLocaleString("en-IN", { maximumFractionDigits: r % 1 ? 2 : 0 });
}
const IST_OFFSET = 330 * 60 * 1000;
/** "2026-12-31T21:00" typed in an IST form → epoch ms */
export function istInputToEpoch(v: string): number | null {
  if (!v) return null;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - IST_OFFSET;
}
export function epochToIstInput(ms: number | null | undefined): string {
  if (ms == null) return "";
  return new Date(ms + IST_OFFSET).toISOString().slice(0, 16);
}
export function fmtIst(ms: number, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    ...opts,
  }).format(new Date(ms));
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}
export function bad(message: string, status = 400) {
  return json({ error: message }, status);
}

/**
 * Keyed hash of the caller's network address (IPv6: the /64 a home or phone gets), so holds can
 * be limited per network without storing addresses. Null when Cloudflare sent no address.
 */
export async function clientKey(req: Request): Promise<string | null> {
  const ip = req.headers.get("cf-connecting-ip");
  const secret = getEnv().SESSION_SECRET;
  if (!ip || !secret) return null;
  let net = ip;
  if (ip.includes(":")) {
    const [head, tail] = ip.toLowerCase().split("::");
    const a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
    const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
    net = full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`net:${net}`)));
  return Array.from(mac.slice(0, 12), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function cleanPhone(p: string): string | null {
  const d = (p || "").replace(/\D/g, "");
  const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}
