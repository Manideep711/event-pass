import { getEnv } from "@/lib/util";
import { sessionCookieHeader, signSession, upsertUser } from "@/lib/auth";

/** Local-only login for testing without Google. Needs DEV_LOGIN=1 in .dev.vars AND a localhost URL. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (getEnv().DEV_LOGIN !== "1" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    return new Response("Not found", { status: 404 });
  }
  const email = url.searchParams.get("email") || "organiser@example.com";
  const user = await upsertUser(email, url.searchParams.get("name") || "Test Organiser", null);
  return new Response(null, {
    status: 302,
    headers: { location: "/dashboard", "set-cookie": sessionCookieHeader(await signSession(user.id), false) },
  });
}
