import type { PaymentProvider } from "./index";

/**
 * Razorpay — plug-in point (not active yet).
 *
 * To enable:
 * 1. Add secrets RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
 *    in cloudflare.config.ts (bindings.secret()) and set them.
 * 2. start(): POST https://api.razorpay.com/v1/orders
 *      { amount: order.amount_paise, currency: "INR", receipt: order.code }
 *    with Basic auth (key_id:key_secret); save returned id in orders.provider_order_id;
 *    return { kind: "razorpay_checkout", keyId, providerOrderId, amount_paise }.
 * 3. submit(): verify HMAC_SHA256(provider_order_id + "|" + razorpay_payment_id, key_secret)
 *    === razorpay_signature, then return { ok: true, status: "paid", ref: razorpay_payment_id }.
 * 4. app/api/payments/razorpay/webhook/route.ts: verify X-Razorpay-Signature over the raw body
 *    with RAZORPAY_WEBHOOK_SECRET; on payment.captured call markPaid(orderId, paymentId)
 *    (it's idempotent, so the webhook and the browser callback can both fire safely).
 * 5. Render Razorpay Checkout on the order page when kind === "razorpay_checkout".
 */
export const razorpayProvider: PaymentProvider = {
  id: "razorpay",
  async start() {
    throw new Error("Razorpay is not configured yet");
  },
  async submit() {
    return { ok: false, error: "Razorpay is not configured yet" };
  },
};
