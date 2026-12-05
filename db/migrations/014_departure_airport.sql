ALTER TABLE trips ADD COLUMN departure_airport text NOT NULL DEFAULT 'ICN'
    CHECK (departure_airport IN ('ICN', 'GMP'));

ALTER TABLE airport_flight_cache
    ADD COLUMN departure_airport text NOT NULL DEFAULT 'ICN'
        CHECK (departure_airport IN ('ICN', 'GMP')),
    DROP CONSTRAINT airport_flight_cache_pkey,
    ADD PRIMARY KEY (departure_airport, flight_number, departure_date);
