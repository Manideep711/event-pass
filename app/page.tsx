import { Brand } from "@/components/Brand";
import { currentUser } from "@/lib/auth";

export default async function Home() {
  const user = await currentUser();
  return (
    <main className="mx-auto max-w-md lg:max-w-6xl px-5 lg:px-8 pb-16">
      <header className="flex items-center justify-between pt-5 pb-3">
        <Brand />
        <a className="btn btn-ghost btn-sm" href={user ? "/dashboard" : "/login"}>{user ? "Dashboard" : "Sign in"}</a>
      </header>

      <div className="lg:grid lg:grid-cols-[1.2fr_1fr] lg:gap-16 lg:items-center lg:min-h-[70dvh]">
      <section className="pt-14 lg:pt-0">
        <div className="eyebrow">Ticketing for independent events</div>
        <h1 className="font-display text-[52px] lg:text-[88px] leading-[0.98] mt-4">
          Sell out the night.<br /><span className="italic text-gold">Own the door.</span>
        </h1>
        <p className="mt-5 text-muted text-[16px] lg:text-[18px] leading-relaxed lg:max-w-xl">
          One link for your farmhouse party, café night, fest or workshop. Payments land in your UPI, guests get a QR pass,
          and your door team scans from any phone — even when the network doesn't.
        </p>
        <a className="btn btn-primary w-full lg:w-auto mt-8" href={user ? "/dashboard/new" : "/login"}>Create an event</a>
      </section>

      <section className="mt-14 lg:mt-0 grid gap-px rounded-[20px] overflow-hidden border border-line bg-line">
        {[
          ["Zero booking fees", "Buyers pay your UPI ID directly. Card payments via Razorpay coming next."],
          ["Hard limits per tier", "Early bird, Stag, Couple, VIP — never oversold, even in a rush."],
          ["Passes on WhatsApp", "Every guest gets a link they can forward to their group."],
          ["Door scanning, offline", "Valid or already used, in under a second, on any phone."],
        ].map(([t, d]) => (
          <div key={t} className="bg-surface p-5">
            <div className="font-semibold">{t}</div>
            <div className="text-sm text-muted mt-1">{d}</div>
          </div>
        ))}
      </section>
      </div>
    </main>
  );
}

export const dynamic = "force-dynamic";
