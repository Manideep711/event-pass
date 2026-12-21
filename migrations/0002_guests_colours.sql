-- Named QR per guest, tier pass colours, richer event page.

-- One name per pass holder, in ticket order (JSON array of strings).
ALTER TABLE orders ADD COLUMN guests_json TEXT;

-- A Couple pass (admits 2) now issues 2 separate QRs: party_pos of party_size.
ALTER TABLE tickets ADD COLUMN party_size INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tickets ADD COLUMN party_pos  INTEGER NOT NULL DEFAULT 1;

-- Pass colour per tier: gold | ivory | rose | sage | slate | onyx (NULL = automatic by name).
ALTER TABLE tiers ADD COLUMN color TEXT;

-- Event page details.
ALTER TABLE events ADD COLUMN organiser_name  TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN organiser_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN age_note        TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN ends_at         INTEGER;
