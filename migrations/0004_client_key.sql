-- Unpaid-seat limit: a keyed hash of the buyer's network address (never the address itself).
ALTER TABLE orders ADD COLUMN client_key TEXT;
