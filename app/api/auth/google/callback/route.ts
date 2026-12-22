import { getEnv } from "@/lib/util";
import { safeEqual, sessionCookieHeader, signSession, upsertUser } from "@/lib/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const env = getEnv();
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieHeader = req.headers.get("cookie") || "";
  const cookieState = cookieHeader
    .split(/;\s*/)
    .find((p) => p.startsWith("ep_oauth_state="))
    ?.slice("ep_oauth_state=".length);
  if (!code || !state || !cookieState || !safeEqual(state, cookieState)) {
    return new Response("Login expired, please try again.", { status: 400 });
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return new Response("Google login failed.", { status: 400 });
  const tok = (await tokenRes.json()) as { access_token: string };
  // Userinfo over TLS straight from Google — no need to verify the id_token signature ourselves.
  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${tok.access_token}` },
  });
  if (!infoRes.ok) return new Response("Google login failed.", { status: 400 });
  const info = (await infoRes.json()) as { email?: string; email_verified?: boolean; name?: string; picture?: string };
  if (!info.email || !info.email_verified) return new Response("Google account email is not verified.", { status: 400 });

  const user = await upsertUser(info.email, info.name ?? null, info.picture ?? null);
  const headers = new Headers({ location: "/dashboard" });
  headers.append("set-cookie", sessionCookieHeader(await signSession(user.id), url.protocol === "https:"));
  headers.append("set-cookie", "ep_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
  return new Response(null, { status: 302, headers });
}
