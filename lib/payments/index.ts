/**
 * Payment provider abstraction.
 *
 * Today: UPI intent (buyer pays the organiser's UPI ID directly, enters UTR,
 * organiser confirms — or auto-confirm for trusted events). Zero fees, no KYC.
 *
 * Next: Razorpay. Implement `razorpay.ts` (create order + verify signature)
 * and set events.payment_provider = 'razorpay'. Nothing else in the app
 * needs to change: the order page renders whatever `start()` returns, and
 * `markPaid()` in lib/orders.ts is the single place tickets get issued.
 */
import { upiProvider } from "./upi";
import { razorpayProvider } from "./razorpay";

export type PayableOrder = {
  id: string;
  code: string;
  token: string;
  amount_paise: number;
  buyer_name: string;
  phone: string;
  email: string;
};
export type PayableEvent = {
  id: string;
  name: string;
  upi_vpa: string;
  upi_payee: string;
  auto_confirm: number;
};

export type PaymentStart =
  | { kind: "upi_intent"; upiUrl: string; vpa: string; payee: string; note: string; amount_paise: number }
  | { kind: "razorpay_checkout"; keyId: string; providerOrderId: string; amount_paise: number }
  | { kind: "free" };

export interface PaymentProvider {
  id: "upi" | "razorpay";
  /** Called when the buyer lands on the order page. */
  start(order: PayableOrder, event: PayableEvent): Promise<PaymentStart>;
  /**
   * Called when the buyer says "I've paid" (UPI: with a UTR; Razorpay: with
   * the checkout handler payload). Returns whether tickets can be issued now
   * ('paid') or need organiser review ('submitted').
   */
  submit(
    order: PayableOrder,
    event: PayableEvent,
    payload: Record<string, string>,
  ): Promise<{ ok: true; status: "paid" | "submitted"; ref: string } | { ok: false; error: string }>;
}

export function getProvider(id: string): PaymentProvider {
  if (id === "razorpay") return razorpayProvider;
  return upiProvider;
}
