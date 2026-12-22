-- Enforce unique payment_ref (UTR) per event at the database level to prevent
-- race conditions where two concurrent submissions reuse the same UTR.
-- Excludes 'FREE' so multiple free orders can coexist on the same event.
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_event_utr
  ON orders(event_id, payment_ref)
  WHERE payment_ref IS NOT NULL AND payment_ref <> 'FREE' AND status IN ('submitted','paid');
