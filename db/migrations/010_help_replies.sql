ALTER TABLE help_requests
    ADD COLUMN reply_code text CHECK (reply_code IN ('call', 'staff', 'continue')),
    ADD COLUMN reply_text text,
    ADD COLUMN reply_seen_at timestamptz;

CREATE INDEX help_requests_unseen_reply_idx ON help_requests (trip_id, acknowledged_at, id)
    WHERE reply_code IS NOT NULL AND reply_seen_at IS NULL;

ALTER TABLE trips ADD COLUMN traveler_cards jsonb;
