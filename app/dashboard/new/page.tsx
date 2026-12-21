import { Brand } from "@/components/Brand";
import { requireUser } from "@/lib/auth";
import NewEventForm from "./NewEventForm";

export default async function NewEvent() {
  await requireUser();
  return (
    <main className="mx-auto max-w-md md:max-w-2xl px-5 pb-16">
      <header className="flex items-center justify-between pt-5 pb-3">
        <Brand small />
        <a className="text-sm text-muted" href="/dashboard">Cancel</a>
      </header>
      <h1 className="font-display text-[40px] leading-none mt-6">New event</h1>
      <NewEventForm />
    </main>
  );
}

export const dynamic = "force-dynamic";
