ALTER TABLE trips
    ADD COLUMN traveler_name text,
    ADD COLUMN arrival_city text,
    ADD COLUMN arrival_country text,
    ADD COLUMN phone_type text NOT NULL DEFAULT 'none'
        CHECK (phone_type IN ('iphone', 'galaxy', 'none')),
    ADD COLUMN current_step integer NOT NULL DEFAULT 1 CHECK (current_step > 0);

ALTER TABLE trip_helpers
    ADD COLUMN helper_name text,
    ADD COLUMN helper_contact text;
