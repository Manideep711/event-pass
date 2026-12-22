import { safeEqual, userFromRequest, type User } from "./auth";
import { bad, db } from "./util";
import type { EventRow } from "./orders";

export type Ctx<P> = { params: Promise<P> };

export async function organiserGuard(req: Request, eventId: string): Promise<{ user: User; event: EventRow } | Response> {
  const user = await userFromRequest(req);
  if (!user) return bad("Please log in", 401);
  const event = await db().prepare("SELECT * FROM events WHERE id=? AND owner_id=?").bind(eventId, user.id).first<EventRow>();
  if (!event) return bad("Event not found", 404);
  return { user, event };
}

export async function scanGuard(req: Request, eventId: string): Promise<EventRow | Response> {
  const k = new URL(req.url).searchParams.get("k") || req.headers.get("x-scan-key") || "";
  const event = await db().prepare("SELECT * FROM events WHERE id=?").bind(eventId).first<EventRow>();
  if (!event || !k || !safeEqual(k, event.scan_key)) return bad("Scanner link is invalid or was reset by the organiser", 403);
  return event;
}
