ALTER TABLE trips ADD COLUMN arrival_date date,
    ADD COLUMN arrival_airport text,
    ADD COLUMN japan_lodging jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN japan_guide_step smallint CHECK (japan_guide_step BETWEEN 0 AND 6);
