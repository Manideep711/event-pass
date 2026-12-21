// End-to-end flow: organiser creates event → buyer pays by UPI → organiser confirms →
// QR passes → gate scanner (real camera pipeline via Chrome's fake webcam) → re-scan rejected
// → offline check-in + sync. Run against `npm run dev`:
//   CHROME=/usr/bin/google-chrome BASE=http://localhost:5173 node scripts/e2e.mjs ./shots
import puppeteer, { KnownDevices } from "puppeteer-core";
import QRCode from "qrcode";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE || "http://localhost:5173";
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const OUT = path.resolve(process.argv[2] || "./shots");
const POSTER = process.env.POSTER || path.join(OUT, "poster.jpg");
fs.mkdirSync(OUT, { recursive: true });
const phone = KnownDevices["iPhone 13"];
const log = (...a) => console.log("•", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const shot = async (page, name, full = false) => {
  const f = path.join(OUT, `${String(++n).padStart(2, "0")}-${name}.png`);
  await page.screenshot({ path: f, fullPage: full });
  log("screenshot", path.basename(f));
};
async function setVal(page, sel, value) {
  await page.$eval(sel, (el, v) => {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}
async function clickText(page, text, tag = "button,a") {
  await page.waitForFunction((t, tag) => [...document.querySelectorAll(tag)].some((b) => b.textContent.trim().startsWith(t) && !b.disabled), { timeout: 15000 }, text, tag);
  await page.evaluate((t, tag) => [...document.querySelectorAll(tag)].find((b) => b.textContent.trim().startsWith(t) && !b.disabled).click(), text, tag);
}
const assert = (c, m) => { if (!c) { console.error("✗ FAIL:", m); process.exit(1); } else log("✓", m); };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });

// ---------- Organiser ----------
const org = await browser.newPage();
await org.emulate(phone);
await org.goto(`${BASE}/api/auth/dev?email=organiser-${Date.now()}@example.com&name=Manideep%20Reddy`, { waitUntil: "networkidle0" });
await shot(org, "dashboard-empty");
await clickText(org, "+ New event");
await org.waitForSelector("#name");
await sleep(1500); // let React hydrate before typing
await setVal(org, "#name", "NYE 2027 at Moonlight Farms");
await setVal(org, "#starts_at", "2026-12-31T20:00");
await setVal(org, "#venue", "Moonlight Farms");
await setVal(org, "#city", "Shankarpally, Hyderabad");
await setVal(org, "#description", "Ring in 2027 under the stars 🌙\nBonfire, DJ Aarav till 1 AM, live BBQ counters and a midnight fireworks countdown.\nCouples & groups welcome. 21+ only.");
await setVal(org, "#upi_vpa", "moonlightfarms@okhdfcbank");
await setVal(org, "#upi_payee", "Moonlight Farms");
await setVal(org, "#organiser_name", "Moonlight Farms");
await setVal(org, "#organiser_phone", "98480 22334");
await setVal(org, "#age_note", "21+");
await shot(org, "create-event-form", true);
await clickText(org, "Create event");
await org.waitForFunction(() => location.pathname.startsWith("/dashboard/e/"), { timeout: 15000 });
const eventId = org.url().split("/").pop();
log("event", eventId);
await org.evaluate((id) => fetch(`/api/events/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ ends_at: "2027-01-01T01:00" }) }), eventId);
await clickText(org, "Setup");
const file = await org.waitForSelector('input[type="file"]');
await file.uploadFile(POSTER);
await org.waitForSelector('img[src^="/api/posters/"]', { timeout: 15000 });
await clickText(org, "Open sales");
await org.waitForFunction(() => document.body.innerText.includes("Sales are open"));
await sleep(400);
await shot(org, "setup-sales-open");
await clickText(org, "Share");
await org.waitForFunction(() => document.body.innerText.includes("/scan/"));
const { publicUrl, scanUrl } = await org.evaluate(() => {
  const m = [...document.querySelectorAll(".font-mono")].map((e) => e.textContent);
  return { publicUrl: m.find((x) => x.includes("/e/")), scanUrl: m.find((x) => x.includes("/scan/")) };
});
await shot(org, "share-links");

// ---------- Buyer (separate browser profile) ----------
const buyerCtx = await browser.createBrowserContext();
const buy = await buyerCtx.newPage();
await buy.emulate(phone);
await buy.goto(publicUrl, { waitUntil: "networkidle0" });
await sleep(1000);
await shot(buy, "public-event-page");
await buy.evaluate(() => window.scrollTo(0, 520));
await sleep(300);
await shot(buy, "public-event-page-scrolled");
await buy.evaluate(() => window.scrollTo(0, 0));
await clickText(buy, "Book pass");
await buy.waitForSelector('button[aria-label="Add Couple"]');
await sleep(300);
await buy.click('button[aria-label="Add Couple"]');
await buy.click('button[aria-label="Add Stag"]');
await sleep(200);
await shot(buy, "booking-sheet");
await clickText(buy, "Continue");
await buy.waitForSelector("#bn");
await setVal(buy, "#bn", "Priya Sharma");
await setVal(buy, "#bp", "98490 12345");
await setVal(buy, "#be", "priya@example.com");
await setVal(buy, '[data-testid="guest-1"]', "Rahul Verma");
await setVal(buy, '[data-testid="guest-2"]', "Ananya Rao");
await sleep(200);
await shot(buy, "guest-names");
await clickText(buy, "Proceed to pay");
await buy.waitForSelector('[data-testid="upi-pay"]', { timeout: 15000 });
await sleep(1200);
const upiHref = await buy.$eval('[data-testid="upi-pay"]', (a) => a.getAttribute("href"));
assert(upiHref.startsWith("upi://pay?pa=moonlightfarms%40okhdfcbank") && upiHref.includes("am=3198.00"), `UPI intent link correct (${upiHref.slice(0, 70)}…)`);
await shot(buy, "upi-payment");
await setVal(buy, "#utr", "436512789012");
await clickText(buy, "Confirm payment");
await buy.waitForFunction(() => document.body.innerText.includes("Verifying your payment"), { timeout: 15000 }).catch(async (e) => { await buy.screenshot({ path: path.join(OUT, "_fail.png") }); console.log("URL", buy.url(), (await buy.evaluate(() => document.body.innerText)).slice(0, 300)); throw e; });
await sleep(500);
await shot(buy, "awaiting-confirmation");

// ---------- Organiser confirms ----------
await clickText(org, "Live");
await org.waitForFunction(() => document.body.innerText.includes("436512789012"), { timeout: 20000 });
await shot(org, "verify-payment");
await clickText(org, "Received ✓");
await org.waitForFunction(() => !document.body.innerText.includes("Check these payments"), { timeout: 15000 });

// ---------- Buyer gets passes (page polls every 5s) ----------
await buy.waitForSelector('[data-testid="ticket"]', { timeout: 20000 });
const guestRows = (await org.evaluate(async (id) => (await (await fetch(`/api/events/${id}/guests`)).json()).guests, eventId));
const byName = Object.fromEntries(guestRows.map((g) => [g.holder_name, g.code]));
assert(guestRows.length === 3 && byName["Priya Sharma"] && byName["Rahul Verma"] && byName["Ananya Rao"], `3 named passes (1 Stag + Couple split in 2): ${guestRows.map((g) => g.holder_name + " " + g.tier).join(", ")}`);
const codes = [byName["Priya Sharma"], byName["Rahul Verma"], byName["Ananya Rao"]];
assert((await buy.$$('[data-testid="pass-stub"]')).length === 2, "wallet shows 1 open pass + 2 stacked");
const wa = await buy.$eval('[data-testid="wa-share"]', (a) => a.href);
assert(wa.startsWith("https://wa.me/?text=") && decodeURIComponent(wa).includes("/o/"), "WhatsApp share link includes the pass link");
await shot(buy, "wallet");
await shot(buy, "wallet-full", true);
await buy.click('[data-testid="pass-stub"]');
await sleep(500);
await shot(buy, "wallet-second-pass");
await buy.goto(`${BASE}/t/${codes[0]}`, { waitUntil: "networkidle0" });
await shot(buy, "single-pass-page");

// ---------- Gate: real camera pipeline with Chrome's fake webcam showing pass #1 ----------
const qrPng = path.join(OUT, "_qr.png");
await QRCode.toFile(qrPng, codes[0], { width: 300, margin: 6 });
const y4m = path.join(OUT, "_qr.y4m");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-i", qrPng, "-vf", "scale=-2:420,pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p", "-t", "2", "-r", "10", y4m]);
const gate = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${y4m}`],
});
const sc = await gate.newPage();
await sc.emulate(phone);
await sc.goto(scanUrl, { waitUntil: "networkidle0" });
await sc.waitForSelector('[data-testid="verdict"][data-kind="ok"]', { timeout: 20000 });
assert(true, "camera scan → VALID");
await sleep(350);
await shot(sc, "gate-valid");
// The camera keeps seeing the same QR. Once the 3s debounce passes it is re-checked → must be rejected.
await sc.waitForSelector('[data-testid="verdict"][data-kind="used"]', { timeout: 20000 });
assert(true, "re-scan of same QR → ALREADY USED");
await sleep(350);
await shot(sc, "gate-already-used");
await gate.close();

// ---------- Gate offline: manual entry, no network ----------
const ctx2 = await browser.createBrowserContext();
const off = await ctx2.newPage();
await off.emulate(phone);
await off.goto(scanUrl, { waitUntil: "networkidle0" });
await sleep(800);
await off.waitForFunction(() => document.querySelector('[data-testid="inside"]')?.textContent === "1", { timeout: 15000 });
await off.setOfflineMode(true);
await off.type('[data-testid="manual"]', codes[1]);
await off.keyboard.press("Enter");
await off.waitForSelector('[data-testid="verdict"][data-kind="ok"]', { timeout: 15000 });
assert(await off.$eval('[data-testid="queue"]', (e) => e.textContent) === "1", "offline check-in → VALID, queued for sync");
await sleep(350);
await shot(off, "gate-offline-valid");
await sleep(3700);
await off.type('[data-testid="manual"]', codes[1]);
await off.keyboard.press("Enter");
await off.waitForSelector('[data-testid="verdict"][data-kind="used"]', { timeout: 15000 });
assert(true, "offline re-scan → ALREADY USED (from phone's local list)");
await sleep(3700);
await off.type('[data-testid="manual"]', "EP-ZZZZ-ZZZZ-ZZZZ");
await off.keyboard.press("Enter");
await off.waitForSelector('[data-testid="verdict"][data-kind="invalid"]', { timeout: 15000 });
assert(true, "unknown code offline → INVALID");
await sleep(350);
await shot(off, "gate-offline-invalid");
await off.setOfflineMode(false);
await off.waitForFunction(() => document.querySelector('[data-testid="queue"]')?.textContent === "0", { timeout: 40000 });
assert(true, "back online → offline check-ins synced to server");

// ---------- Dashboard ----------
await clickText(org, "Live");
await org.reload({ waitUntil: "networkidle0" });
await org.waitForFunction(() => document.body.innerText.includes("2 / 3 checked in"), { timeout: 20000 });
assert(true, "dashboard shows 2/3 checked in");
await shot(org, "dashboard-live", true);
await org.goto(`${BASE}/dashboard`, { waitUntil: "networkidle0" });
await shot(org, "events-list");
await org.goto(`${BASE}/dashboard/e/${eventId}`, { waitUntil: "networkidle0" });
await sleep(800);
await clickText(org, "Guests");
await org.waitForSelector("input[placeholder^='Search']");
await org.type("input[placeholder^='Search']", "priya");
await sleep(900);
await shot(org, "guest-list-search");
const csv = await org.evaluate(async (id) => (await fetch(`/api/events/${id}/export`)).text(), eventId);
fs.writeFileSync(path.join(OUT, "guests.csv"), csv);
assert(csv.split("\r\n").length === 4 && csv.includes("Rahul Verma") && csv.includes("436512789012"), "CSV export has all 3 named passes with UTR");

await browser.close();
for (const f of ["_qr.png", "_qr.y4m"]) fs.rmSync(path.join(OUT, f), { force: true });
console.log("\nALL CHECKS PASSED");
