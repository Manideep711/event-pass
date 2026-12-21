import { getEnv, urlToken } from "@/lib/util";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const env = getEnv();
  if (!env.GOOGLE_CLIENT_ID) return new Response("Google login is not configured (GOOGLE_CLIENT_ID missing).", { status: 500 });
  const state = urlToken(24);
  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  const secure = url.protocol === "https:";
  return new Response(null, {
    status: 302,
    headers: {
      location: `https://accounts.google.com/o/oauth2/v2/auth?${q}`,
      "set-cookie": `ep_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure ? "; Secure" : ""}`,
    },
  });
}
