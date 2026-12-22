// Multi-agent booking & concurrency simulation against a running EventPass server.
// Usage: node scripts/stress-sim.mjs [http://localhost:5173]
const BASE = process.argv[2] || "http://localhost:5173";

const results = [];
const bugs = [];
function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✓ PASS" : "✗ FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) bugs.push({ name, detail });
}

class Client {
  constructor(label) {
    this.label = label;
    this.cookie = "";
  }
  async req(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (this.cookie) headers.cookie = this.cookie;
    if (opts.json !== undefined) {
      headers["content-type"] = "application/json";
      opts.body = JSON.stringify(opts.json);
    }
    const res = await fetch(`${BASE}${path}`, { redirect: "manual", ...opts, headers });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0];
      if (pair.endsWith("=")) this.cookie = "";
      else this.cookie = pair;
    }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    return { status: res.status, text, data, headers: res.headers };
  }
}

async function run() {
  const ts = Date.now();
  const org = new Client("organiser-1");
  const org2 = new Client("organiser-2");

  // ── 0. Dev login for two separate organisers ──────────────────────────────
  const l1 = await org.req(`/api/auth/dev?email=sim-org1-${ts}@example.com&name=Sim%20Org%201`);
  record("Organiser 1 dev login", l1.status === 302 && org.cookie.startsWith("ep_session="), `status=${l1.status}`);
  if (!org.cookie) throw new Error("Cannot continue without organiser session cookie");

  const l2 = await org2.req(`/api/auth/dev?email=sim-org2-${ts}@example.com&name=Sim%20Org%202`);
  record("Organiser 2 dev login", l2.status === 302 && org2.cookie.startsWith("ep_session="), `status=${l2.status}`);

  // ── 1. Create event with NO UPI first, test sales_open guard ──────────────
  const created = await org.req("/api/events", {
    method: "POST",
    json: {
      name: `Stress Sim Event ${ts}`,
      starts_at: "2026-12-31T21:00",
      venue: "QA Arena",
      city: "Hyderabad",
      description: "Automated multi-agent load & bug-hunt simulation",
      upi_vpa: "",
      upi_payee: "QA Arena",
      tiers: [
        { preset: "stag", price: 499, quantity: 5 },
        { preset: "couple", price: 899, quantity: 2 },
      ],
    },
  });
  record("Create event", created.status === 200 && !!created.data?.id, `status=${created.status} slug=${created.data?.slug}`);
  const { id: eventId, slug } = created.data;

  // Opening sales without a valid UPI VPA must be rejected
  const badOpen = await org.req(`/api/events/${eventId}`, { method: "PATCH", json: { sales_open: true } });
  record("Reject opening sales without valid UPI ID", badOpen.status === 400, `status=${badOpen.status} err=${badOpen.data?.error}`);

  // Set valid UPI and open sales
  const openOk = await org.req(`/api/events/${eventId}`, {
    method: "PATCH",
    json: { sales_open: true, upi_vpa: "qaarena@okhdfcbank", upi_payee: "QA Arena" },
  });
  record("Open sales with valid UPI ID", openOk.status === 200, `status=${openOk.status}`);

  // Fetch event + tiers
  const evData = await org.req(`/api/events/${eventId}`);
  const scanKey = evData.data.event.scan_key;
  const stag = evData.data.tiers.find((t) => t.name === "Stag");
  const couple = evData.data.tiers.find((t) => t.name === "Couple");
  record("Event tiers loaded", !!stag && !!couple, `stag=${stag?.quantity} couple=${couple?.quantity}`);

  // Reduce Couple max_per_order to 1 so we can test duplicate tier_id bypass
  const patchCouple = await org.req(`/api/events/${eventId}/tiers/${couple.id}`, {
    method: "PATCH",
    json: { max_per_order: 1 },
  });
  record("Set Couple max_per_order = 1", patchCouple.status === 200, `status=${patchCouple.status}`);

  // ── 2. Bad / NaN input on tier PATCH ──────────────────────────────────────
  const nanPatch = await org.req(`/api/events/${eventId}/tiers/${stag.id}`, {
    method: "PATCH",
    json: { price: "not-a-number" },
  });
  record("Reject NaN price on tier PATCH", nanPatch.status === 400, `status=${nanPatch.status} err=${nanPatch.data?.error}`);

  // ── 3. Cross-organiser & unauthenticated access checks ────────────────────
  const anon = new Client("anon");
  const unauthRes = await anon.req(`/api/events/${eventId}`);
  record("Unauthenticated GET /api/events/[id] -> 401", unauthRes.status === 401, `status=${unauthRes.status}`);

  const crossOrg = await org2.req(`/api/events/${eventId}`);
  record("Cross-organiser GET /api/events/[id] -> 404", crossOrg.status === 404, `status=${crossOrg.status}`);

  const badScan = await anon.req(`/api/scan/${eventId}/manifest?k=wrong-key`);
  record("Invalid scan_key -> 403", badScan.status === 403, `status=${badScan.status}`);

  // ── 4. Duplicate tier_id bypass attack ────────────────────────────────────
  const dupTierBuyer = new Client("dup-tier-buyer");
  const dupTierRes = await dupTierBuyer.req(`/api/public/e/${slug}/order`, {
    method: "POST",
    json: {
      name: "Dup Tier Tester",
      phone: "9849000099",
      email: "dup@example.com",
      items: [
        { tier_id: couple.id, qty: 1 },
        { tier_id: couple.id, qty: 1 },
      ],
    },
  });
  record("Reject duplicate tier_id exceeding max_per_order (400, not 500)", dupTierRes.status === 400, `status=${dupTierRes.status} err=${dupTierRes.data?.error}`);

  // ── 5. Oversell race: 20 concurrent buyers for 5 Stag seats ───────────────
  const buyers = Array.from({ length: 20 }, (_, i) => new Client(`stag-buyer-${i + 1}`));
  const stagOrders = await Promise.all(
    buyers.map((b, i) =>
      b.req(`/api/public/e/${slug}/order`, {
        method: "POST",
        json: {
          name: `Buyer ${i + 1}`,
          phone: `98490${String(10000 + i).slice(-5)}`,
          email: `buyer${i + 1}@example.com`,
          items: [{ tier_id: stag.id, qty: 1 }],
        },
      }),
    ),
  );
  const wonOrders = stagOrders.filter((r) => r.status === 200);
  const lostOrders = stagOrders.filter((r) => r.status === 409);
  const serverErrs = stagOrders.filter((r) => r.status >= 500);
  record(
    "Oversell race: 20 concurrent buyers for 5 Stag seats",
    wonOrders.length === 5 && lostOrders.length === 15 && serverErrs.length === 0,
    `won=${wonOrders.length} soldOut409=${lostOrders.length} err5xx=${serverErrs.length}`,
  );

  // ── 6. Duplicate UTR race: 5 winning buyers submit the SAME UTR at once ───
  const sharedUtr = `SIM${String(ts).slice(-9)}`;
  const utrResponses = await Promise.all(
    wonOrders.map((o, i) =>
      new Client(`utr-racer-${i}`).req(`/api/public/o/${o.data.token}/submit`, {
        method: "POST",
        json: { utr: sharedUtr },
      }),
    ),
  );
  const utrOk = utrResponses.filter((r) => r.status === 200);
  const utr409 = utrResponses.filter((r) => r.status === 409);
  const utr5xx = utrResponses.filter((r) => r.status >= 500);
  record(
    "Duplicate UTR race: 5 concurrent submits with same UTR",
    utrOk.length === 1 && utr409.length === 4 && utr5xx.length === 0,
    `accepted=${utrOk.length} rejected409=${utr409.length} err5xx=${utr5xx.length}`,
  );

  // ── 7. Second buyer submits a different valid UTR, organiser rejects it ───
  const secondUtr = `REJ${String(ts).slice(-9)}`;
  const sub2 = await new Client("utr-buyer-2").req(`/api/public/o/${wonOrders[1].data.token}/submit`, {
    method: "POST",
    json: { utr: secondUtr },
  });
  record("Second buyer submits distinct valid UTR", sub2.status === 200, `status=${sub2.status}`);

  const ordersNow = (await org.req(`/api/events/${eventId}/orders`)).data.orders;
  const submittedOrder = ordersNow.find((o) => o.payment_ref === sharedUtr);
  const toRejectOrder = ordersNow.find((o) => o.payment_ref === secondUtr);
  record("Organiser sees both submitted orders awaiting verification", !!submittedOrder && !!toRejectOrder, `count=${ordersNow.length}`);

  // ── 8. Confirm submitted order + double-confirm idempotency ───────────────
  const c1 = await org.req(`/api/events/${eventId}/orders/${submittedOrder.id}`, { method: "POST", json: { action: "confirm" } });
  const c2 = await org.req(`/api/events/${eventId}/orders/${submittedOrder.id}`, { method: "POST", json: { action: "confirm" } });
  const guestsAfterConfirm = (await org.req(`/api/events/${eventId}/guests`)).data.guests;
  record(
    "Organiser confirm + double-confirm is idempotent (1 ticket)",
    c1.status === 200 && c2.status === 200 && guestsAfterConfirm.length === 1,
    `c1=${c1.status} c2=${c2.status} tickets=${guestsAfterConfirm.length}`,
  );

  // ── 9. Reject submitted order releases its seat back into inventory ───────
  const rej = await org.req(`/api/events/${eventId}/orders/${toRejectOrder.id}`, { method: "POST", json: { action: "reject" } });
  const rebuy = await new Client("rebuyer").req(`/api/public/e/${slug}/order`, {
    method: "POST",
    json: { name: "Rebuyer", phone: "9849011122", items: [{ tier_id: stag.id, qty: 1 }] },
  });
  record("Rejecting order releases seat for new buyer", rej.status === 200 && rebuy.status === 200, `reject=${rej.status} rebuy=${rebuy.status}`);

  // ── 9b. Rejected order's UTR can be reused cleanly on the new order ───────
  const reuseUtr = await new Client("rebuyer").req(`/api/public/o/${rebuy.data.token}/submit`, {
    method: "POST",
    json: { utr: secondUtr },
  });
  record("Rejected order UTR can be reused on new booking", reuseUtr.status === 200, `status=${reuseUtr.status} err=${reuseUtr.data?.error || ""}`);

  // ── 9c. Invalid inputs & chaos checks ─────────────────────────────────────
  const badUtr = await new Client("bad-utr").req(`/api/public/o/${wonOrders[2].data.token}/submit`, {
    method: "POST",
    json: { utr: "123" },
  });
  record("Reject short invalid UTR (400)", badUtr.status === 400, `status=${badUtr.status}`);

  const badPhone = await new Client("bad-phone").req(`/api/public/e/${slug}/order`, {
    method: "POST",
    json: { name: "Bad Phone", phone: "12345", items: [{ tier_id: couple.id, qty: 1 }] },
  });
  record("Reject invalid phone number (400)", badPhone.status === 400, `status=${badPhone.status}`);

  const negQty = await new Client("neg-qty").req(`/api/public/e/${slug}/order`, {
    method: "POST",
    json: { name: "Neg Qty", phone: "9849012345", items: [{ tier_id: couple.id, qty: -3 }] },
  });
  record("Reject negative ticket qty (400)", negQty.status === 400, `status=${negQty.status}`);

  const missingSlug = await new Client("missing").req("/api/public/e/does-not-exist-xyz/order", {
    method: "POST",
    json: { name: "Ghost", phone: "9849012345", items: [{ tier_id: couple.id, qty: 1 }] },
  });
  record("Unknown event slug -> 404", missingSlug.status === 404, `status=${missingSlug.status}`);

  const badJson = await fetch(`${BASE}/api/public/e/${slug}/order`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-valid-json",
  });
  record("Malformed JSON body returns 400 (not 500)", badJson.status === 400, `status=${badJson.status}`);

  // ── 9d. Two concurrent FREE orders both succeed on live D1 ────────────────
  const freeTierRes = await org.req(`/api/events/${eventId}/tiers`, {
    method: "POST",
    json: { name: "Guest List Free", price: 0, quantity: 5, admits: 1 },
  });
  record("Create free tier", freeTierRes.status === 200, `status=${freeTierRes.status}`);
  const evAfterFree = (await org.req(`/api/events/${eventId}`)).data;
  const freeTier = evAfterFree.tiers.find((t) => t.name === "Guest List Free");
  if (freeTier) {
    const [f1, f2] = await Promise.all([
      new Client("free-1").req(`/api/public/e/${slug}/order`, {
        method: "POST",
        json: { name: "Free Guest 1", phone: "9849022211", items: [{ tier_id: freeTier.id, qty: 1 }] },
      }),
      new Client("free-2").req(`/api/public/e/${slug}/order`, {
        method: "POST",
        json: { name: "Free Guest 2", phone: "9849022212", items: [{ tier_id: freeTier.id, qty: 1 }] },
      }),
    ]);
    record("Two concurrent FREE orders both succeed (no UTR index collision)", f1.status === 200 && f2.status === 200, `f1=${f1.status} f2=${f2.status}`);
  }

  // ── 9e. Rotate scan_key invalidates old scanner link ──────────────────────
  const rot = await org.req(`/api/events/${eventId}`, { method: "PATCH", json: { rotate_scan_key: true } });
  const oldKeyCheck = await anon.req(`/api/scan/${eventId}/manifest?k=${scanKey}`);
  const newScanKey = (await org.req(`/api/events/${eventId}`)).data.event.scan_key;
  const newKeyCheck = await anon.req(`/api/scan/${eventId}/manifest?k=${newScanKey}`);
  record("Rotate scan_key revokes old link & enables new link", rot.status === 200 && oldKeyCheck.status === 403 && newKeyCheck.status === 200, `old=${oldKeyCheck.status} new=${newKeyCheck.status}`);

  // ── 10. Two gate scanners race the exact same QR at the same instant ──────
  const ticketCode = guestsAfterConfirm[0].code;
  const [s1, s2] = await Promise.all([
    new Client("gate-1").req(`/api/scan/${eventId}/checkin?k=${newScanKey}`, { method: "POST", json: { code: ticketCode, device: "gate-1" } }),
    new Client("gate-2").req(`/api/scan/${eventId}/checkin?k=${newScanKey}`, { method: "POST", json: { code: ticketCode, device: "gate-2" } }),
  ]);
  const scanResults = [s1.data?.result, s2.data?.result].sort();
  record(
    "Simultaneous dual gate scan: exactly 1 ok, 1 used",
    scanResults[0] === "ok" && scanResults[1] === "used",
    `results=${JSON.stringify(scanResults)}`,
  );

  // ── 11. Couple pass splits into 2 named QR tickets ────────────────────────
  const coupleBuy = await new Client("couple-buyer").req(`/api/public/e/${slug}/order`, {
    method: "POST",
    json: {
      name: "=Aarav Mehta",
      phone: "9849098765",
      email: "aarav@example.com",
      items: [{ tier_id: couple.id, qty: 1 }],
      guests: ["=Aarav Mehta", "Neha Kapoor"],
    },
  });
  const coupleUtr = `CPL${String(ts).slice(-9)}`;
  await new Client("couple-buyer").req(`/api/public/o/${coupleBuy.data.token}/submit`, { method: "POST", json: { utr: coupleUtr } });
  const allOrders = (await org.req(`/api/events/${eventId}/orders`)).data.orders;
  const coupleOrder = allOrders.find((o) => o.payment_ref === coupleUtr);
  await org.req(`/api/events/${eventId}/orders/${coupleOrder.id}`, { method: "POST", json: { action: "confirm" } });
  const guestsFinal = (await org.req(`/api/events/${eventId}/guests`)).data.guests;
  const hasAarav = guestsFinal.some((g) => g.holder_name === "=Aarav Mehta");
  const hasNeha = guestsFinal.some((g) => g.holder_name === "Neha Kapoor");
  record("Couple pass issues 2 separate named QR tickets", hasAarav && hasNeha && guestsFinal.length === 5, `totalTickets=${guestsFinal.length} aarav=${hasAarav} neha=${hasNeha}`);

  // ── 12. CSV formula injection check (=Aarav Mehta must be escaped) ────────
  const csv = await org.req(`/api/events/${eventId}/export`);
  record("CSV export neutralizes formula injection (=Aarav Mehta)", csv.status === 200 && csv.text.includes('"\'=Aarav Mehta"'), `status=${csv.status}`);

  // ── Summary ───────────────────────────────────────────────────────────────
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n════════════════════════════════════════`);
  console.log(`SIMULATION COMPLETE: ${passed}/${results.length} scenarios passed, ${bugs.length} failed`);
  if (bugs.length) {
    console.log("Bugs found:");
    for (const b of bugs) console.log(`  - ${b.name}: ${b.detail}`);
    process.exit(1);
  }
}

run().catch((e) => {
  console.error("Simulation crashed:", e);
  process.exit(1);
});
