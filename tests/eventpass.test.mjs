import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = path.resolve(import.meta.dirname, "..");

function createTestDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0001_init.sql", "0002_guests_colours.sql", "0003_unique_utr.sql"]) {
    const sql = fs.readFileSync(path.join(ROOT, "migrations", file), "utf8");
    db.exec(sql);
  }
  db.exec(`
    INSERT INTO users (id, email, name, created_at) VALUES ('u1', 'org@example.com', 'Org', 1000);
    INSERT INTO events (id, owner_id, slug, name, starts_at, upi_vpa, upi_payee, scan_key, created_at)
      VALUES ('e1', 'u1', 'nye-2027', 'NYE 2027', 2000, 'test@okaxis', 'Test Org', 'secret-scan-key', 1000);
    INSERT INTO tiers (id, event_id, name, price_paise, quantity, reserved, admits, max_per_order)
      VALUES ('t1', 'e1', 'Stag', 99900, 2, 0, 1, 5);
  `);
  return db;
}

describe("D1 migrations & payment/inventory constraints", () => {
  it("prevents overselling via CHECK (reserved <= quantity)", () => {
    const db = createTestDb();
    db.prepare("UPDATE tiers SET reserved = reserved + 2 WHERE id = 't1'").run();
    assert.throws(
      () => db.prepare("UPDATE tiers SET reserved = reserved + 1 WHERE id = 't1'").run(),
      /CHECK constraint failed/,
    );
    db.close();
  });

  it("rejects duplicate UTR on the same event at DB level", () => {
    const db = createTestDb();
    const ins = db.prepare(`
      INSERT INTO orders (id, event_id, token, code, buyer_name, phone, amount_paise, status, payment_provider, payment_ref, created_at, expires_at)
      VALUES (?, 'e1', ?, ?, 'Buyer', '9849012345', 99900, ?, 'upi', ?, 1000, 2000)
    `);
    ins.run("o1", "tok1", "EPAAAA", "submitted", "436512789012");
    assert.throws(
      () => ins.run("o2", "tok2", "EPBBBB", "paid", "436512789012"),
      /UNIQUE constraint failed/,
    );
    // Cancelled/expired order does not block reusing the UTR on a valid booking
    db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = 'o1'").run();
    ins.run("o3", "tok3", "EPCCCC", "submitted", "436512789012");
    db.close();
  });

  it("allows multiple FREE orders on the same event", () => {
    const db = createTestDb();
    const ins = db.prepare(`
      INSERT INTO orders (id, event_id, token, code, buyer_name, phone, amount_paise, status, payment_provider, payment_ref, created_at, expires_at)
      VALUES (?, 'e1', ?, ?, 'Guest', '9849012345', 0, 'paid', 'upi', 'FREE', 1000, 2000)
    `);
    ins.run("o1", "tok1", "EPFREE1");
    ins.run("o2", "tok2", "EPFREE2");
    const count = db.prepare("SELECT COUNT(*) AS n FROM orders WHERE payment_ref = 'FREE'").get();
    assert.equal(count.n, 2);
    db.close();
  });

  it("enforces idempotent ticket issuance via UNIQUE(order_id, seq)", () => {
    const db = createTestDb();
    db.prepare(`
      INSERT INTO orders (id, event_id, token, code, buyer_name, phone, amount_paise, status, payment_provider, created_at, expires_at)
      VALUES ('o1', 'e1', 'tok1', 'EPAAAA', 'Priya', '9849012345', 99900, 'paid', 'upi', 1000, 2000)
    `).run();
    const insTicket = db.prepare(`
      INSERT OR IGNORE INTO tickets (id, code, order_id, seq, event_id, tier_id, holder_name, admits, created_at)
      VALUES (?, ?, 'o1', 1, 'e1', 't1', 'Priya', 1, 1000)
    `);
    insTicket.run("k1", "EP-2345-6789-ABCD");
    insTicket.run("k2", "EP-WXYZ-2345-6789");
    const count = db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE order_id = 'o1'").get();
    assert.equal(count.n, 1);
    db.close();
  });

  it("allows only one successful gate check-in per ticket", () => {
    const db = createTestDb();
    db.prepare(`
      INSERT INTO orders (id, event_id, token, code, buyer_name, phone, amount_paise, status, payment_provider, created_at, expires_at)
      VALUES ('o1', 'e1', 'tok1', 'EPAAAA', 'Priya', '9849012345', 99900, 'paid', 'upi', 1000, 2000)
    `).run();
    db.prepare(`
      INSERT INTO tickets (id, code, order_id, seq, event_id, tier_id, holder_name, admits, created_at)
      VALUES ('k1', 'EP-2345-6789-ABCD', 'o1', 1, 'e1', 't1', 'Priya', 1, 1000)
    `).run();
    const checkin = db.prepare(`
      UPDATE tickets SET checked_in_at = ?, checked_in_by = ?
      WHERE code = ? AND event_id = 'e1' AND status = 'valid' AND checked_in_at IS NULL
    `);
    assert.equal(checkin.run(3000, "gate-1", "EP-2345-6789-ABCD").changes, 1);
    assert.equal(checkin.run(3001, "gate-2", "EP-2345-6789-ABCD").changes, 0);
    db.close();
  });
});

describe("UPI payment provider", async () => {
  const { upiProvider } = await import("../lib/payments/upi.ts");

  it("builds a valid UPI intent URL for paid orders", async () => {
    const res = await upiProvider.start(
      { id: "o1", code: "EP1234", amount_paise: 319800 },
      { name: "NYE 2027", upi_vpa: "moonlight@okhdfcbank", upi_payee: "Moonlight Farms", auto_confirm: 0 },
    );
    assert.equal(res.kind, "upi_intent");
    assert.ok(res.upiUrl.startsWith("upi://pay?"));
    assert.ok(res.upiUrl.includes("pa=moonlight%40okhdfcbank"));
    assert.ok(res.upiUrl.includes("am=3198.00"));
    assert.ok(res.upiUrl.includes("cu=INR"));
  });

  it("returns free kind for zero-amount orders", async () => {
    const res = await upiProvider.start(
      { id: "o1", code: "EPFREE", amount_paise: 0 },
      { name: "Free Meetup", upi_vpa: "", upi_payee: "", auto_confirm: 0 },
    );
    assert.deepEqual(res, { kind: "free" });
  });

  it("validates and normalizes UTR submissions", async () => {
    const bad = await upiProvider.submit({}, { auto_confirm: 0 }, { utr: "123" });
    assert.equal(bad.ok, false);

    const submitted = await upiProvider.submit({}, { auto_confirm: 0 }, { utr: " 4365 1278 abcd " });
    assert.deepEqual(submitted, { ok: true, status: "submitted", ref: "43651278ABCD" });

    const auto = await upiProvider.submit({}, { auto_confirm: 1 }, { utr: "436512789012" });
    assert.deepEqual(auto, { ok: true, status: "paid", ref: "436512789012" });
  });
});

describe("Security & validation regressions", () => {
  it("exports safeEqual from lib/auth.ts and uses it in guard & OAuth callback", () => {
    const guardSrc = fs.readFileSync(path.join(ROOT, "lib", "guard.ts"), "utf8");
    const cbSrc = fs.readFileSync(path.join(ROOT, "app", "api", "auth", "google", "callback", "route.ts"), "utf8");
    assert.match(guardSrc, /safeEqual\(k,\s*event\.scan_key\)/);
    assert.match(cbSrc, /safeEqual\(state,\s*cookieState\)/);
    assert.match(cbSrc, /if \(!infoRes\.ok\)/);
  });

  it("merges duplicate tier_id entries in order route", () => {
    const orderSrc = fs.readFileSync(path.join(ROOT, "app", "api", "public", "e", "[slug]", "order", "route.ts"), "utf8");
    assert.match(orderSrc, /qtyByTier/);
  });

  it("validates finite numbers on tier PATCH", () => {
    const tierSrc = fs.readFileSync(path.join(ROOT, "app", "api", "events", "[id]", "tiers", "[tierId]", "route.ts"), "utf8");
    assert.match(tierSrc, /Number\.isFinite/);
  });

  it("catches UNIQUE constraint errors in UTR submit route", () => {
    const submitSrc = fs.readFileSync(path.join(ROOT, "app", "api", "public", "o", "[token]", "submit", "route.ts"), "utf8");
    assert.match(submitSrc, /UNIQUE constraint failed/);
  });

  it("neutralizes whitespace-prefixed CSV formulas", () => {
    const csvSrc = fs.readFileSync(path.join(ROOT, "app", "api", "events", "[id]", "export", "route.ts"), "utf8");
    assert.ok(csvSrc.includes(String.raw`[\s]*[=+\-@\t\r]`));
  });

  it("blocks confirming a pending order without a UTR unless forced", () => {
    const ordSrc = fs.readFileSync(path.join(ROOT, "app", "api", "events", "[id]", "orders", "[orderId]", "route.ts"), "utf8");
    assert.match(ordSrc, /o\.status === "pending" && !o\.payment_ref && !force/);
  });
});
