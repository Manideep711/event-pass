import type { PaymentProvider } from "./index";

export const upiProvider: PaymentProvider = {
  id: "upi",

  async start(order, event) {
    if (order.amount_paise === 0) return { kind: "free" };
    const note = `${order.code} ${event.name}`.slice(0, 50);
    const params = new URLSearchParams({
      pa: event.upi_vpa,
      pn: event.upi_payee || event.name,
      am: (order.amount_paise / 100).toFixed(2),
      cu: "INR",
      tn: note,
      tr: order.code,
    });
    return {
      kind: "upi_intent",
      upiUrl: `upi://pay?${params.toString().replace(/\+/g, "%20")}`,
      vpa: event.upi_vpa,
      payee: event.upi_payee || event.name,
      note,
      amount_paise: order.amount_paise,
    };
  },

  async submit(_order, event, payload) {
    // UTR / UPI ref is 12 digits for most apps; allow 10-22 alphanumerics for edge cases.
    const ref = (payload.utr || "").replace(/\s/g, "").toUpperCase();
    if (!/^[0-9A-Z]{10,22}$/.test(ref)) {
      return { ok: false, error: "Enter the 12-digit UPI transaction ID (UTR) from your payment app." };
    }
    return { ok: true, status: event.auto_confirm ? "paid" : "submitted", ref };
  },
};
