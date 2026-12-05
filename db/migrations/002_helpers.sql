CREATE TABLE trip_helpers (
    trip_id bigint PRIMARY KEY REFERENCES trips (id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE help_requests (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trip_id bigint NOT NULL REFERENCES trip_helpers (trip_id) ON DELETE CASCADE,
    step_number integer NOT NULL CHECK (step_number > 0),
    step_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX help_requests_trip_created_idx ON help_requests (trip_id, created_at DESC);
