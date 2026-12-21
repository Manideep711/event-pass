import { SESSION_COOKIE } from "@/lib/auth";
export async function GET() {
  return new Response(null, { status: 302, headers: { location: "/", "set-cookie": `${SESSION_COOKIE}=; Path=/; Max-Age=0` } });
}
