import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { ownedEvent, requireUser } from "@/lib/auth";
import type { EventRow } from "@/lib/orders";
import EventManager from "./EventManager";

export default async function ManageEvent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const event = await ownedEvent<EventRow>(id, user);
  if (!event) notFound();
  return (
    <main className="mx-auto max-w-md md:max-w-3xl lg:max-w-6xl px-5 lg:px-8 pb-24">
      <header className="flex items-center justify-between pt-5 pb-3">
        <Brand small />
        <a className="text-sm text-muted" href="/dashboard">All events</a>
      </header>
      <EventManager id={event.id} />
    </main>
  );
}

export const dynamic = "force-dynamic";
