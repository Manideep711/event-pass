/** Razorpay webhook — see lib/payments/razorpay.ts for the wiring checklist. */
export async function POST() {
  return new Response("Razorpay not enabled", { status: 501 });
}
