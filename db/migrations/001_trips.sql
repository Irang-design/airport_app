CREATE TABLE trips (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    flight_number text NOT NULL,
    booking_reference text NOT NULL,
    departure_at timestamptz NOT NULL,
    traveler_token_hash text NOT NULL UNIQUE,
    checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
    completed_steps text[] NOT NULL DEFAULT ARRAY[]::text[],
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE airport_flight_cache (
    flight_number text NOT NULL,
    departure_date date NOT NULL,
    flight_data jsonb NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (flight_number, departure_date)
);
