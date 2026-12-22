import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, getEnv } from "./util";

export const SESSION_COOKIE = "ep_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type User = { id: string; email: string; name: string | null; picture: string | null };

const enc = new TextEncoder();
function b64url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function hmac(data: string): Promise<string> {
  const secret = getEnv().SESSION_SECRET;
  if (!secret || secret.length < 16) throw new Error("SESSION_SECRET missing or too short");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function signSession(userId: string): Promise<string> {
  const payload = `${userId}.${Date.now() + MAX_AGE * 1000}`;
  return `${payload}.${await hmac(payload)}`;
}
async function verifySession(value: string | undefined): Promise<string | null> {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [uid, exp, sig] = parts;
  if (+exp < Date.now()) return null;
  return safeEqual(sig, await hmac(`${uid}.${exp}`)) ? uid : null;
}

export function sessionCookieHeader(value: string, secure: boolean) {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure ? "; Secure" : ""}`;
}

function readCookie(req: Request, name: string): string | undefined {
  const h = req.headers.get("cookie") || "";
  for (const part of h.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
}

async function loadUser(uid: string | null): Promise<User | null> {
  if (!uid) return null;
  return (await db().prepare("SELECT id,email,name,picture FROM users WHERE id=?").bind(uid).first<User>()) ?? null;
}

/** For route handlers. */
export async function userFromRequest(req: Request): Promise<User | null> {
  return loadUser(await verifySession(readCookie(req, SESSION_COOKIE)));
}
/** For server components. */
export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  return loadUser(await verifySession(jar.get(SESSION_COOKIE)?.value));
}
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u!;
}

export async function upsertUser(email: string, name: string | null, picture: string | null): Promise<User> {
  const id = crypto.randomUUID();
  await db()
    .prepare(
      `INSERT INTO users (id,email,name,picture,created_at) VALUES (?,?,?,?,?)
       ON CONFLICT(email) DO UPDATE SET name=excluded.name, picture=excluded.picture`,
    )
    .bind(id, email.toLowerCase(), name, picture, Date.now())
    .run();
  return (await db().prepare("SELECT id,email,name,picture FROM users WHERE email=?").bind(email.toLowerCase()).first<User>())!;
}

/** Load an event only if the user owns it. */
export async function ownedEvent<T = Record<string, unknown>>(eventId: string, user: User | null): Promise<T | null> {
  if (!user) return null;
  return (await db().prepare("SELECT * FROM events WHERE id=? AND owner_id=?").bind(eventId, user.id).first<T>()) ?? null;
}
