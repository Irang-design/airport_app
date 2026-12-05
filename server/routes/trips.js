const { createHash, randomBytes } = require('node:crypto');
const express = require('express');
const pool = require('../db');
const { generateSteps } = require('../services/steps');

const router = express.Router();
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

function parseTrip(body) {
  const {
    travelerName, flightNumber, bookingRef, departureDate, departureTime,
    arrivalCity, arrivalCountry, phoneType, helperName, helperContact,
  } = body ?? {};
  const required = [travelerName, flightNumber, bookingRef, arrivalCity, arrivalCountry];
  if (required.some((value) => typeof value !== 'string' || !value.trim() || value.length > 120)
    || !/^[A-Z]{2}$/i.test(arrivalCountry.trim())
    || !['iphone', 'galaxy', 'none'].includes(phoneType)
    || typeof departureDate !== 'string'
    || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(departureDate)
    || typeof departureTime !== 'string'
    || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(departureTime)
    || [helperName, helperContact].some((value) => value != null
      && (typeof value !== 'string' || value.length > 200))) return null;

  const localTime = `${departureDate}T${departureTime}:00`;
  const calendarCheck = new Date(`${localTime}Z`);
  if (!Number.isFinite(calendarCheck.getTime())
    || calendarCheck.toISOString().slice(0, 10) !== departureDate) return null;

  return {
    travelerName: travelerName.trim(),
    flightNumber: flightNumber.replace(/\s/g, '').toUpperCase(),
    bookingRef: bookingRef.trim().toUpperCase(),
    departureAt: `${localTime}+09:00`,
    arrivalCity: arrivalCity.trim(),
    arrivalCountry: arrivalCountry.trim().toUpperCase(),
    phoneType,
    helperName: helperName?.trim() || null,
    helperContact: helperContact?.trim() || null,
  };
}

router.use(express.json({ limit: '16kb' }));
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/', async (req, res) => {
  const trip = parseTrip(req.body);
  if (!trip) return res.status(400).json({ error: '여행 정보를 다시 확인해 주세요.' });
  if (!pool) return res.status(503).json({ error: '여행 정보를 저장할 수 없어요.' });

  const travelerToken = randomBytes(32).toString('base64url');
  const helperToken = randomBytes(32).toString('base64url');
  await pool.query(`
    WITH new_trip AS (
      INSERT INTO trips (
        traveler_name, flight_number, booking_reference, departure_at,
        arrival_city, arrival_country, phone_type, traveler_token_hash
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id
    )
    INSERT INTO trip_helpers (trip_id, token_hash, helper_name, helper_contact)
    SELECT id, $9, $10, $11 FROM new_trip
  `, [
    trip.travelerName, trip.flightNumber, trip.bookingRef, trip.departureAt,
    trip.arrivalCity, trip.arrivalCountry, trip.phoneType, hashToken(travelerToken),
    hashToken(helperToken), trip.helperName, trip.helperContact,
  ]);
  return res.status(201).json({ travelerToken, helperToken });
});

router.param('travelerToken', async (req, res, next, token) => {
  const notFound = () => res.status(404).json({ error: '여행 정보를 찾을 수 없어요' });
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return notFound();
  if (!pool) return res.status(503).json({ error: '여행 정보를 불러올 수 없어요.' });
  const { rows: [trip] } = await pool.query(`
    SELECT id, traveler_name AS "travelerName", flight_number AS "flightNumber",
      booking_reference AS "bookingRef", departure_at AS "departureAt",
      arrival_city AS "arrivalCity", arrival_country AS "arrivalCountry",
      phone_type AS "phoneType", checklist, current_step AS "currentStep"
    FROM trips WHERE traveler_token_hash = $1
  `, [hashToken(token)]);
  if (!trip) return notFound();

  req.trip = trip;
  req.steps = generateSteps(trip, {});
  next();
});

router.get('/:travelerToken', (req, res) => {
  const { steps, trip } = req;
  res.json({
    steps,
    checklist: trip.checklist,
    currentStep: Math.min(trip.currentStep, steps.length + 1),
  });
});

router.post('/:travelerToken/progress', async (req, res) => {
  const { currentStep, checklist } = req.body ?? {};
  const { steps, trip } = req;
  const checklistIds = new Set(steps[0].checklist.map(({ id }) => id));
  if (!Number.isInteger(currentStep) || currentStep < 1 || currentStep > steps.length + 1
    || !checklist || typeof checklist !== 'object' || Array.isArray(checklist)
    || Object.entries(checklist).some(([id, checked]) => !checklistIds.has(id) || typeof checked !== 'boolean')) {
    return res.status(400).json({ error: '진행 상태를 다시 확인해 주세요.' });
  }

  const result = await pool.query(`
    UPDATE trips
    SET checklist = $1, current_step = $2
    WHERE id = $3
  `, [JSON.stringify(checklist), currentStep, trip.id]);
  return result.rowCount
    ? res.json({ checklist, currentStep })
    : res.status(404).json({ error: '여행 정보를 찾을 수 없어요' });
});

module.exports = router;
