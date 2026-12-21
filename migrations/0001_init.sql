-- EventPass schema (Cloudflare D1 / SQLite)
-- All timestamps are epoch milliseconds (UTC). Display is in IST.
-- Money is stored in paise (integer) to avoid float errors.

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  name        TEXT,
  picture     TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE posters (
  id          TEXT PRIMARY KEY,
  mime        TEXT NOT NULL,
  data_b64    TEXT NOT NULL,          -- client-resized JPEG/WebP, ~100-250 KB
  created_at  INTEGER NOT NULL
);

CREATE TABLE events (
  id               TEXT PRIMARY KEY,
  owner_id         TEXT NOT NULL REFERENCES users(id),
  slug             TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL,
  starts_at        INTEGER NOT NULL,
  venue            TEXT NOT NULL DEFAULT '',
  city             TEXT NOT NULL DEFAULT '',
  description      TEXT NOT NULL DEFAULT '',
  poster_id        TEXT REFERENCES posters(id),
  -- sales window
  sales_open       INTEGER NOT NULL DEFAULT 0,       -- master switch
  sales_close_at   INTEGER,                           -- optional auto-close
  -- payments
  payment_provider TEXT NOT NULL DEFAULT 'upi',       -- 'upi' | 'razorpay' (next)
  upi_vpa          TEXT NOT NULL DEFAULT '',
  upi_payee        TEXT NOT NULL DEFAULT '',
  auto_confirm     INTEGER NOT NULL DEFAULT 0,        -- issue tickets as soon as buyer submits UTR
  hold_minutes     INTEGER NOT NULL DEFAULT 15,
  -- gate
  scan_key         TEXT NOT NULL,                     -- secret in the staff scanner link
  created_at       INTEGER NOT NULL
);
CREATE INDEX idx_events_owner ON events(owner_id);

CREATE TABLE tiers (
  id             TEXT PRIMARY KEY,
  event_id       TEXT NOT NULL REFERENCES events(id),
  name           TEXT NOT NULL,                      -- Early bird / Stag / Couple / VIP
  description    TEXT NOT NULL DEFAULT '',
  price_paise    INTEGER NOT NULL CHECK (price_paise >= 0),
  quantity       INTEGER NOT NULL CHECK (quantity >= 0),
  reserved       INTEGER NOT NULL DEFAULT 0,         -- held + sold
  admits         INTEGER NOT NULL DEFAULT 1,         -- Couple = 2
  max_per_order  INTEGER NOT NULL DEFAULT 10,
  sales_start_at INTEGER,
  sales_end_at   INTEGER,                            -- e.g. early bird ends
  active         INTEGER NOT NULL DEFAULT 1,
  sort           INTEGER NOT NULL DEFAULT 0,
  -- THE oversell guard. Any UPDATE pushing reserved past quantity fails,
  -- and because reservations run inside a D1 batch (a transaction),
  -- the whole order rolls back.
  CHECK (reserved >= 0 AND reserved <= quantity)
);
CREATE INDEX idx_tiers_event ON tiers(event_id);

CREATE TABLE orders (
  id                TEXT PRIMARY KEY,
  event_id          TEXT NOT NULL REFERENCES events(id),
  token             TEXT NOT NULL UNIQUE,            -- unguessable, used in buyer links
  code              TEXT NOT NULL UNIQUE,            -- short human ref, goes in UPI note
  buyer_name        TEXT NOT NULL,
  phone             TEXT NOT NULL,
  email             TEXT NOT NULL DEFAULT '',
  amount_paise      INTEGER NOT NULL,
  -- pending   : seats held, waiting for payment (expires after hold_minutes)
  -- submitted : buyer says paid + gave UTR, waiting for organiser check (no expiry)
  -- paid      : tickets issued
  -- expired / cancelled : seats released
  status            TEXT NOT NULL CHECK (status IN ('pending','submitted','paid','expired','cancelled')),
  payment_provider  TEXT NOT NULL,
  payment_ref       TEXT,                            -- UTR / razorpay_payment_id
  provider_order_id TEXT,                            -- razorpay order id (later)
  created_at        INTEGER NOT NULL,
  expires_at        INTEGER NOT NULL,
  paid_at           INTEGER
);
CREATE INDEX idx_orders_event_status ON orders(event_id, status);

CREATE TABLE order_items (
  order_id     TEXT NOT NULL REFERENCES orders(id),
  tier_id      TEXT NOT NULL REFERENCES tiers(id),
  qty          INTEGER NOT NULL CHECK (qty > 0),
  price_paise  INTEGER NOT NULL,
  PRIMARY KEY (order_id, tier_id)
);
CREATE INDEX idx_order_items_tier ON order_items(tier_id);

CREATE TABLE tickets (
  id             TEXT PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,               -- what the QR encodes
  order_id       TEXT NOT NULL REFERENCES orders(id),
  seq            INTEGER NOT NULL,                   -- 1..n within the order
  event_id       TEXT NOT NULL REFERENCES events(id),
  tier_id        TEXT NOT NULL REFERENCES tiers(id),
  holder_name    TEXT NOT NULL,
  admits         INTEGER NOT NULL DEFAULT 1,
  status         TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','void')),
  checked_in_at  INTEGER,
  checked_in_by  TEXT,
  created_at     INTEGER NOT NULL,
  UNIQUE (order_id, seq)                             -- makes ticket issuing idempotent
);
CREATE INDEX idx_tickets_event ON tickets(event_id);

CREATE TABLE scan_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id   TEXT NOT NULL,
  code       TEXT NOT NULL,
  result     TEXT NOT NULL,                          -- ok | used | invalid | void
  device     TEXT,
  offline    INTEGER NOT NULL DEFAULT 0,
  at         INTEGER NOT NULL
);
CREATE INDEX idx_scan_log_event ON scan_log(event_id, at);
