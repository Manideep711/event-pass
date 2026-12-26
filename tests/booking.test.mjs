// Runs the real route handlers and lib/orders.ts against an in-memory SQLite that behaves like D1.
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = path.resolve(import.meta.dirname, "..");
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "cloudflare:workers") return { url: "data:text/javascript,export const env = globalThis.__env;", shortCircuit: true };
    if (spec.startsWith("next/")) return { url: "data:text/javascript,export const cookies = () => {}, headers = () => {}, redirect = () => {};", shortCircuit: true };
    const base = spec.startsWith("@/") ? path.join(ROOT, spec.slice(2)) : spec.startsWith(".") && ctx.parentURL?.startsWith("file:") ? path.join(path.dirname(new URL(ctx.parentURL).pathname.replace(/^\/([A-Za-z]:)/, "$1")), spec) : null;
    if (base) for (const f of [`${base}.ts`, path.join(base, "index.ts")]) if (fs.existsSync(f)) return { url: pathToFileURL(f).href, shortCircuit: true };
    return next(spec, ctx);
  },
});

let sql;
/** Just enough of the D1 API: numbered/positional binds, and batch() as one all-or-nothing transaction. */
const d1 = {
  prepare(q) {
    const make = (args) => {
      const run = () => {
        const st = sql.prepare(q);
        const a = /\?\d/.test(q) ? [Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]))] : args;
        if (/^\s*SELECT/i.test(q)) return { results: st.all(...a), meta: { changes: 0 } };
        return { results: [], meta: { changes: Number(st.run(...a).changes) } };
      };
      return { bind: (...v) => make(v), run: async () => run(), all: async () => run(), first: async () => run().results[0] ?? null, _run: run };
    };
    return make([]);
  },
  async batch(stmts) {
    sql.exec("BEGIN");
    try { const r = stmts.map((s) => s._run()); sql.exec("COMMIT"); return r; } catch (e) { sql.exec("ROLLBACK"); throw e; }
  },
};
globalThis.__env = { DB: d1, SESSION_SECRET: "test-secret-0123456789abcdef" };

const at = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const orderRoute = await at("app/api/public/e/[slug]/order/route.ts");
const submitRoute = await at("app/api/public/o/[token]/submit/route.ts");
const listRoute = await at("app/api/events/[id]/orders/route.ts");
const actRoute = await at("app/api/events/[id]/orders/[orderId]/route.ts");
const { eventStats } = await at("lib/orders.ts");
const { clientKey } = await at("lib/util.ts");
const auth = await at("lib/auth.ts");
const cookie = auth.sessionCookieHeader(await auth.signSession("u1"), false).split(";")[0];

const req = (body, headers = {}) => new Request("http://localhost/x", { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) });
const out = async (r) => ({ status: r.status, ...(await r.json()) });
const book = async (phone, qty, ip, tier = "t1") => out(await orderRoute.POST(req({ name: "Buyer", phone, items: [{ tier_id: tier, qty }] }, ip ? { "cf-connecting-ip": ip } : {}), { params: Promise.resolve({ slug: "show" }) }));
const pay = async (token, utr) => out(await submitRoute.POST(req({ utr }), { params: Promise.resolve({ token }) }));
const list = async () => (await out(await listRoute.GET(req(null, { cookie }), { params: Promise.resolve({ id: "e1" }) }))).orders;
const act = async (orderId, action) => out(await actRoute.POST(req({ action }, { cookie }), { params: Promise.resolve({ id: "e1", orderId }) }));
const row = (token) => sql.prepare("SELECT * FROM orders WHERE token=?").get(token);
const reserved = (t = "t1") => sql.prepare("SELECT reserved FROM tiers WHERE id=?").get(t).reserved;
const expire = (token) => sql.prepare("UPDATE orders SET expires_at=1 WHERE token=?").run(token);

beforeEach(() => {
  sql = new DatabaseSync(":memory:");
  for (const f of fs.readdirSync(path.join(ROOT, "migrations")).sort()) sql.exec(fs.readFileSync(path.join(ROOT, "migrations", f), "utf8"));
  sql.exec(`
    INSERT INTO users (id,email,name,created_at) VALUES ('u1','org@example.com','Org',1);
    INSERT INTO events (id,owner_id,slug,name,starts_at,sales_open,upi_vpa,upi_payee,scan_key,created_at) VALUES ('e1','u1','show','Show',${Date.now() + 864e5},1,'a@okaxis','Org','k',1);
    INSERT INTO tiers (id,event_id,name,price_paise,quantity,max_per_order) VALUES ('t1','e1','Stag',50000,100,10),('t2','e1','VIP',90000,2,10),('t3','e1','Free',0,100,10);`);
});

/** A holds both VIP seats, lets the hold lapse, then B buys them. */
async function lateCase() {
  const a = await book("9000000001", 2, null, "t2");
  expire(a.token);
  const b = await book("9000000002", 2, null, "t2");
  assert.equal(b.status, 200);
  return { a, b };
}

describe("late payments", () => {
  for (const auto of [0, 1]) {
    it(`keeps the UTR and shows it to the organiser when seats are gone (auto_confirm=${auto})`, async () => {
      const { a, b } = await lateCase();
      await pay(b.token, "111111111111");
      sql.prepare("UPDATE events SET auto_confirm=?").run(auto);
      const r = await pay(a.token, "222222222222");
      assert.deepEqual([r.status, r.late], ["expired", true]);
      assert.deepEqual([row(a.token).status, row(a.token).payment_ref], ["expired", "222222222222"]);
      const late = (await list()).find((o) => o.status === "expired");
      assert.equal(late.payment_ref, "222222222222");
      assert.equal((await eventStats("e1")).totals.to_verify, 2);
      assert.equal(reserved("t2"), 2);
      assert.equal(sql.prepare("SELECT COUNT(*) n FROM tickets").get().n, 0);
    });
  }

  it("closing a refunded late payment removes it without touching other people's seats", async () => {
    const { a } = await lateCase();
    await pay(a.token, "222222222222");
    assert.equal((await act(row(a.token).id, "reject")).ok, true);
    assert.equal(row(a.token).status, "cancelled");
    assert.equal(reserved("t2"), 2);
    assert.equal((await list()).length, 0);
  });

  it("issues the passes if the organiser adds seats, and refuses while still sold out", async () => {
    const { a } = await lateCase();
    await pay(a.token, "222222222222");
    assert.equal((await act(row(a.token).id, "confirm")).status, 409);
    assert.equal(row(a.token).payment_ref, "222222222222");
    sql.exec("UPDATE tiers SET quantity=4 WHERE id='t2'");
    assert.equal((await act(row(a.token).id, "confirm")).status, 200);
    assert.deepEqual([row(a.token).status, row(a.token).payment_ref, reserved("t2")], ["paid", "222222222222", 4]);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM tickets").get().n, 2);
  });

  it("still accepts a late payment normally when seats are free", async () => {
    const a = await book("9000000001", 2, null, "t2");
    expire(a.token);
    await book("9000000009", 1); // any booking sweeps expired holds
    assert.equal(row(a.token).status, "expired");
    assert.equal((await pay(a.token, "222222222222")).status, "submitted");
    assert.equal(reserved("t2"), 2);
  });

  it("does not let a saved late UTR be used on another booking, and lets the buyer correct a typo", async () => {
    const { a } = await lateCase();
    await pay(a.token, "222222222222");
    const c = await book("9000000003", 1);
    assert.match((await pay(c.token, "222222222222")).error, /already used/);
    await pay(a.token, "333333333333");
    assert.equal(row(a.token).payment_ref, "333333333333");
  });

  it("does not list ordinary expired holds", async () => {
    await lateCase();
    assert.equal((await list()).length, 0);
  });
});

describe("unpaid-seat limit", () => {
  it("stops one phone at 10 unpaid seats and holds nothing extra", async () => {
    assert.equal((await book("9000000001", 6)).status, 200);
    assert.equal((await book("9000000001", 4)).status, 200);
    const r = await book("9000000001", 1);
    assert.equal(r.status, 429);
    assert.equal(reserved(), 10);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM orders").get().n, 2);
    assert.equal((await book("9000000002", 5)).status, 200); // someone else is unaffected
  });

  it("counts made-up payment IDs that nobody has confirmed", async () => {
    const a = await book("9000000001", 10);
    await pay(a.token, "999999999999");
    assert.equal((await book("9000000001", 1)).status, 429);
  });

  it("frees the buyer after payment is confirmed, or after the hold expires", async () => {
    const a = await book("9000000001", 10);
    await pay(a.token, "444444444444");
    await act(row(a.token).id, "confirm");
    const b = await book("9000000001", 10);
    assert.equal(b.status, 200);
    expire(b.token);
    assert.equal((await book("9000000001", 3)).status, 200);
    assert.equal(reserved(), 13);
  });

  it("allows one large first booking across ticket types", async () => {
    sql.exec("UPDATE tiers SET quantity=50 WHERE id='t2'");
    const r = await out(await orderRoute.POST(req({ name: "Big", phone: "9000000001", items: [{ tier_id: "t1", qty: 10 }, { tier_id: "t2", qty: 10 }] }), { params: Promise.resolve({ slug: "show" }) }));
    assert.equal(r.status, 200);
    assert.deepEqual([reserved("t1"), reserved("t2")], [10, 10]);
  });

  it("stops one network at 30 unpaid seats even when the phone number changes", async () => {
    for (let i = 1; i <= 3; i++) assert.equal((await book(`900000000${i}`, 10, "203.0.113.7")).status, 200);
    assert.equal((await book("9000000004", 1, "203.0.113.7")).status, 429);
    assert.equal(reserved(), 30);
    assert.equal((await book("9000000004", 1, "203.0.113.8")).status, 200);
  });

  it("does not block free passes", async () => {
    await book("9000000001", 10);
    assert.equal((await book("9000000001", 2, null, "t3")).status, 200);
  });

  it("stores a hash, never the address, and groups an IPv6 /64", async () => {
    const k = (ip) => clientKey(req(null, { "cf-connecting-ip": ip }));
    const a = await k("203.0.113.7");
    assert.match(a, /^[0-9a-f]{24}$/);
    assert.equal(await k("2401:4900:1:2:aaaa::1"), await k("2401:4900:0001:0002:bbbb:1:2:3"));
    assert.notEqual(await k("2401:4900:1:2::1"), await k("2401:4900:1:3::1"));
    assert.equal(await clientKey(req(null)), null);
  });
});
