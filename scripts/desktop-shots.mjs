// Desktop screenshots of a seeded local server: node scripts/desktop-shots.mjs <outDir> <eventUrl> <ordersUrl>
import puppeteer from "puppeteer-core";
const [out, eventUrl, walletUrl, scanUrl] = process.argv.slice(2);
const BASE = new URL(eventUrl).origin;
const b = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (n) => { await p.evaluate(() => document.fonts.ready); await sleep(600); await p.screenshot({ path: `${out}/${n}.png` }); console.log(n); };
const click = (t) => p.evaluate((t) => [...document.querySelectorAll("button,a")].find((b) => b.textContent.trim().startsWith(t)).click(), t);
await p.goto(BASE, { waitUntil: "networkidle0" }); await shot("01-landing");
await p.goto(eventUrl, { waitUntil: "networkidle0" }); await sleep(800); await shot("02-event");
await click("Book pass"); await sleep(500);
await p.click('button[aria-label="Add Couple"]'); await p.click('button[aria-label="Add Stag"]'); await shot("03-booking-dialog");
await click("Continue"); await sleep(400);
for (const [sel, v] of [["#bn", "Neha Gupta"], ["#bp", "9811122233"]]) { await p.type(sel, v); }
await shot("04-booking-names");
await click("Proceed to pay"); await p.waitForFunction(() => location.pathname.startsWith("/o/")); await sleep(1200); await shot("05-payment");
await p.goto(walletUrl, { waitUntil: "networkidle0" }); await shot("06-passes");
await p.goto(`${BASE}/api/auth/dev?email=demo@eventpass.local&name=Manideep`, { waitUntil: "networkidle0" }); await shot("07-dashboard");
await p.evaluate(() => document.querySelector('a[href^="/dashboard/e/"]').click()); await p.waitForFunction(() => document.body.innerText.toLowerCase().includes("at the entrance")); await shot("08-live");
await click("Guests"); await sleep(900); await shot("09-guests");
await click("Setup"); await sleep(700); await shot("10-setup");
await p.goto(scanUrl, { waitUntil: "networkidle0" }); await shot("11-scanner");
await b.close();
