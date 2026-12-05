ALTER TABLE help_requests
    ADD COLUMN step_title text,
    ADD COLUMN acknowledged_at timestamptz;

CREATE INDEX help_requests_unread_idx
    ON help_requests (trip_id, created_at DESC) WHERE acknowledged_at IS NULL;

CREATE TABLE staff_help_translations (
    source_text text PRIMARY KEY,
    japanese_text text NOT NULL
);
