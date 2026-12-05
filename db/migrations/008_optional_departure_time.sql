ALTER TABLE trips ADD COLUMN departure_date date;

UPDATE trips SET departure_date = (departure_at AT TIME ZONE 'Asia/Seoul')::date;

ALTER TABLE trips
    ALTER COLUMN departure_date SET NOT NULL,
    ALTER COLUMN departure_at DROP NOT NULL;
