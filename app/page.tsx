import { Brand } from "@/components/Brand";
import { currentUser } from "@/lib/auth";

export default async function Home() {
  const user = await currentUser();
  return (
    <main className="mx-auto max-w-md px-5 pb-16">
      <header className="flex items-center justify-between pt-5 pb-3">
        <Brand />
        <a className="btn btn-ghost btn-sm" href={user ? "/dashboard" : "/login"}>{user ? "Dashboard" : "Sign in"}</a>
      </header>

      <section className="pt-14">
        <div className="eyebrow">Ticketing for independent events</div>
        <h1 className="font-display text-[52px] leading-[0.98] mt-4">
          Sell out the night.<br /><span className="italic text-gold">Own the door.</span>
        </h1>
        <p className="mt-5 text-muted text-[16px] leading-relaxed">
          One link for your farmhouse party, café night, fest or workshop. Payments land in your UPI, guests get a QR pass,
          and your door team scans from any phone — even when the network doesn't.
        </p>
        <a className="btn btn-primary w-full mt-8" href={user ? "/dashboard/new" : "/login"}>Create an event</a>
      </section>

      <section className="mt-14 grid gap-px rounded-[20px] overflow-hidden border border-line bg-line">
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
    </main>
  );
}

export const dynamic = "force-dynamic";
