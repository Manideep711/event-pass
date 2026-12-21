// Fills a running local dev server with a demo event so you can click around.
//   npm run dev        (in one terminal)
//   npm run seed       (in another)   → prints the links to open
// Uses the local-only dev login, so it works only against localhost with DEV_LOGIN=1 in .dev.vars.
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:5173";
let cookie = "";
async function call(path, opts = {}) {
  const r = await fetch(BASE + path, { redirect: "manual", ...opts, headers: { "content-type": "application/json", cookie, ...(opts.headers || {}) } });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (r.status >= 400) throw new Error(`${path} → ${r.status} ${text.slice(0, 200)}`);
  return body;
}

// Wait for the dev server (first start can take a minute while it compiles).
for (let i = 0; ; i++) {
  try { const r = await fetch(BASE + "/login"); if (r.ok) break; } catch {}
  if (i > 90) throw new Error("Dev server didn't start on " + BASE);
  await new Promise((r) => setTimeout(r, 2000));
}
await call("/api/auth/dev?email=demo@eventpass.local&name=Manideep");
const ev = await call("/api/events", {
  method: "POST",
  body: JSON.stringify({
    name: "NYE 2027 at Moonlight Farms",
    starts_at: "2026-12-31T20:00",
    venue: "Moonlight Farms",
    city: "Shankarpally, Hyderabad",
    description: "Ring in 2027 under the stars.\nBonfire, DJ Aarav till 1 AM, live BBQ counters and a midnight fireworks countdown.\nCouples & groups welcome. 21+ only.",
    upi_vpa: "moonlightfarms@okhdfcbank",
    upi_payee: "Moonlight Farms",
    organiser_name: "Moonlight Farms",
    organiser_phone: "9848022334",
    age_note: "21+",
    tiers: [
      { preset: "early", price: 799, quantity: 50 },
      { preset: "stag", price: 1199, quantity: 100 },
      { preset: "couple", price: 1999, quantity: 60 },
      { preset: "vip", price: 3499, quantity: 20 },
    ],
  }),
});
const img = fs.readFileSync(new URL("../public/demo-poster.jpg", import.meta.url)).toString("base64");
await call(`/api/events/${ev.id}/poster`, { method: "POST", body: JSON.stringify({ dataUrl: `data:image/jpeg;base64,${img}` }) });
await call(`/api/events/${ev.id}`, { method: "PATCH", body: JSON.stringify({ sales_open: true, ends_at: "2027-01-01T01:00" }) });

const full = await call(`/api/events/${ev.id}`);
const tier = (n) => full.tiers.find((t) => t.name === n).id;
const guestsOf = [
  ["Priya Sharma", "9849012345", [["Stag", 1], ["Couple", 1]], ["Priya Sharma", "Rahul Verma", "Ananya Rao"]],
  ["Karthik Reddy", "9876501234", [["VIP", 2]], ["Karthik Reddy", "Sneha Iyer"]],
  ["Arjun Nair", "9000012345", [["Early bird", 3]], ["Arjun Nair", "Vikram Das", "Meera Pillai"]],
  ["Divya Menon", "9123456780", [["Couple", 2]], ["Divya Menon", "Rohan Menon", "Kavya S", "Aditya K"]],
  ["Sai Teja", "9988776655", [["Stag", 1]], ["Sai Teja"]],
];
let firstToken = "";
for (const [i, [name, phone, items, guests]] of guestsOf.entries()) {
  const o = await call(`/api/public/e/${ev.slug}/order`, {
    method: "POST",
    body: JSON.stringify({ name, phone, guests, items: items.map(([t, q]) => ({ tier_id: tier(t), qty: q })) }),
  });
  if (!firstToken) firstToken = o.token;
  await call(`/api/public/o/${o.token}/submit`, { method: "POST", body: JSON.stringify({ utr: String(436512789000 + i) }) });
  if (i < 4) {
    const pending = await call(`/api/events/${ev.id}/orders`);
    const mine = pending.orders.find((x) => x.buyer_name === name);
    await call(`/api/events/${ev.id}/orders/${mine.id}`, { method: "POST", body: JSON.stringify({ action: "confirm" }) });
  }
}
const scan = (await call(`/api/events/${ev.id}`)).event.scan_key;
const m = await call(`/api/scan/${ev.id}/manifest?k=${scan}`);
for (const t of m.tickets.slice(0, 4)) await call(`/api/scan/${ev.id}/checkin?k=${scan}`, { method: "POST", body: JSON.stringify({ code: t.c, device: "Gate 1" }) });

const links = [
  ["Event page", "What buyers see from your WhatsApp / Instagram link", `${BASE}/e/${ev.slug}`],
  ["Passes", "Priya's wallet: 3 tier-coloured passes, one QR per person", `${BASE}/o/${firstToken}`],
  ["Organiser dashboard", "Live sales, payments to verify, guest list, CSV", `${BASE}/api/auth/dev?email=demo@eventpass.local&name=Manideep`],
  ["Gate scanner", "Door staff view (camera + type a code)", `${BASE}/scan/${ev.id}?k=${scan}`],
];
fs.writeFileSync(new URL("../demo-links.html", import.meta.url), `<!doctype html><meta charset="utf-8"><title>EventPass demo</title>
<body style="margin:0;background:#0c0b0a;color:#f3eee6;font:16px system-ui;display:grid;place-items:center;min-height:100vh">
<div style="max-width:440px;width:100%;padding:24px"><div style="letter-spacing:.16em;font-size:11px;color:#948a7f;text-transform:uppercase">EventPass · local demo</div>
<h1 style="font:400 40px Georgia,serif;margin:8px 0 20px">Open a screen</h1>
${links.map(([t, d, u]) => `<a href="${u}" target="_blank" style="display:block;text-decoration:none;color:inherit;background:#151311;border:1px solid #2a2622;border-radius:18px;padding:16px 18px;margin:10px 0"><b>${t}</b><div style="color:#948a7f;font-size:14px;margin-top:4px">${d}</div></a>`).join("")}
<p style="color:#948a7f;font-size:13px">Tip: press F12 → phone icon (Ctrl+Shift+M) to view at phone size — the app is designed for phones.</p></div>`);

console.log(`
Demo ready:
  Event page (buyer):   ${BASE}/e/${ev.slug}
  Passes (wallet):      ${BASE}/o/${firstToken}
  Organiser dashboard:  ${BASE}/api/auth/dev?email=demo@eventpass.local&name=Manideep
  Gate scanner:         ${BASE}/scan/${ev.id}?k=${scan}
`);
