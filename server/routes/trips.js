const { createHash, randomBytes } = require('node:crypto');
const express = require('express');
const pool = require('../db');
const { generateSteps } = require('../services/steps');
const { dateInSeoul, getFlightInfo, getDepartureCongestion } = require('../services/airport');

const router = express.Router();
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

function parseTrip(body) {
  const {
    travelerName, airline, flightNumber, bookingRef, departureDate, departureTime,
    arrivalCity, arrivalCountry, phoneType, helperName, helperContact,
  } = body ?? {};
  const required = [travelerName, flightNumber, arrivalCity, arrivalCountry];
  if (required.some((value) => typeof value !== 'string' || !value.trim() || value.length > 120)
    || !/^[A-Z]{2}$/i.test(arrivalCountry.trim())
    || (airline != null && (typeof airline !== 'string' || airline.length > 120))
    || (bookingRef != null && (typeof bookingRef !== 'string' || bookingRef.length > 120))
    || !['iphone', 'galaxy', 'none'].includes(phoneType)
    || typeof departureDate !== 'string'
    || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(departureDate)
    || (departureTime != null && (typeof departureTime !== 'string'
      || (departureTime.trim() && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(departureTime.trim()))))
    || [helperName, helperContact].some((value) => value != null
      && (typeof value !== 'string' || value.length > 200))) return null;

  const calendarCheck = new Date(`${departureDate}T00:00:00Z`);
  if (!Number.isFinite(calendarCheck.getTime())
    || calendarCheck.toISOString().slice(0, 10) !== departureDate) return null;

  return {
    travelerName: travelerName.trim(),
    airline: airline?.trim() || null,
    flightNumber: flightNumber.replace(/\s/g, '').toUpperCase(),
    bookingRef: bookingRef?.trim().toUpperCase() || null,
    departureDate,
    departureAt: departureTime?.trim() ? `${departureDate}T${departureTime.trim()}:00+09:00` : null,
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
        arrival_city, arrival_country, phone_type, traveler_token_hash, airline, departure_date
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $12, $13)
      RETURNING id
    )
    INSERT INTO trip_helpers (trip_id, token_hash, helper_name, helper_contact)
    SELECT id, $9, $10, $11 FROM new_trip
  `, [
    trip.travelerName, trip.flightNumber, trip.bookingRef, trip.departureAt,
    trip.arrivalCity, trip.arrivalCountry, trip.phoneType, hashToken(travelerToken),
    hashToken(helperToken), trip.helperName, trip.helperContact, trip.airline, trip.departureDate,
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
      to_char(departure_date, 'YYYY-MM-DD') AS "departureDate",
      arrival_city AS "arrivalCity", arrival_country AS "arrivalCountry",
      phone_type AS "phoneType", checklist, current_step AS "currentStep",
      current_step_id AS "currentStepId"
    FROM trips WHERE traveler_token_hash = $1
  `, [hashToken(token)]);
  if (!trip) return notFound();

  req.trip = trip;
  next();
});

function readTripFlight(trip, now) {
  return getFlightInfo(trip.flightNumber, trip.departureDate, now);
}

function currentTime(req) {
  const value = req.query.now;
  const localHosts = ['localhost', '127.0.0.1', '[::1]', '::1'];
  const loopbackAddresses = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
  if (req.app.locals.allowTimeOverride
    && localHosts.includes(req.hostname)
    && loopbackAddresses.includes(req.socket.remoteAddress)
    && typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    const date = new Date(`${value}:00+09:00`);
    if (Number.isFinite(date.getTime()) && dateInSeoul(date) === value.slice(0, 10)) return date;
  }
  return new Date();
}

router.get('/:travelerToken', async (req, res) => {
  const { trip } = req;
  const now = currentTime(req);
  const flight = await readTripFlight(trip, now);
  const departureAt = trip.departureAt ?? (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(flight.departureTime ?? '')
    ? new Date(`${trip.departureDate}T${flight.departureTime}:00+09:00`) : null);
  const untilDeparture = departureAt ? departureAt.getTime() - now.getTime() : NaN;
  const congestion = untilDeparture >= 0 && untilDeparture <= 4 * 60 * 60 * 1000
    && trip.departureDate === dateInSeoul(now)
    ? await getDepartureCongestion(flight.terminal, now)
    : { pending: departureAt ? untilDeparture > 0 : trip.departureDate >= dateInSeoul(now) };
  const steps = generateSteps({ ...trip, departureAt }, { ...flight, congestion });
  const baseSteps = generateSteps(trip);
  const stepId = trip.currentStepId ?? (baseSteps[trip.currentStep - 1]?.id ?? 'complete');
  let stepIndex = steps.findIndex(({ id }) => id === stepId);
  if (stepId === 'shuttle-train' && stepIndex < 0) {
    stepIndex = steps.findIndex(({ id }) => id === 'boarding-gate');
  }
  const flightAlerts = [];
  if (flight.delayed) flightAlerts.push(`${trip.flightNumber} 항공편이 지연됐어요.`);
  if (flight.gateChanged) {
    flightAlerts.push(flight.gate
      ? `탑승 게이트가 ${flight.gate}번으로 바뀌었어요.`
      : '탑승 게이트가 바뀌었어요. 공항 전광판을 확인하세요.');
  }
  res.json({
    steps,
    checklist: trip.checklist,
    currentStep: stepIndex >= 0 ? stepIndex + 1 : steps.length + 1,
    flightAlerts,
  });
});

router.post('/:travelerToken/progress', async (req, res) => {
  const { currentStep, currentStepId, checklist } = req.body ?? {};
  const { trip } = req;
  // A saved step ID refers to the itinerary the traveler saw, even after a flight refresh.
  const steps = currentStepId === undefined
    ? generateSteps(trip, await readTripFlight(trip))
    : generateSteps(trip);
  const checklistIds = new Set(steps[0].checklist.map(({ id }) => id));
  const idAtStep = (cards) => currentStep === cards.length + 1 ? 'complete' : cards[currentStep - 1]?.id;
  if (!Number.isInteger(currentStep) || currentStep < 1 || currentStep > steps.length + 2
    || !checklist || typeof checklist !== 'object' || Array.isArray(checklist)
    || Object.entries(checklist).some(([id, checked]) => !checklistIds.has(id) || typeof checked !== 'boolean')) {
    return res.status(400).json({ error: '진행 상태를 다시 확인해 주세요.' });
  }
  const plainId = idAtStep(steps);
  const shuttleId = currentStepId === undefined ? undefined
    : idAtStep(generateSteps(trip, { terminal: '제1여객터미널', gate: '101' }));
  const savedId = currentStepId ?? plainId;
  if (!savedId || (savedId !== plainId && savedId !== shuttleId)) {
    return res.status(400).json({ error: '진행 상태를 다시 확인해 주세요.' });
  }

  const result = await pool.query(`
    UPDATE trips
    SET checklist = $1, current_step = $2, current_step_id = $3
    WHERE id = $4
  `, [JSON.stringify(checklist), currentStep, savedId, trip.id]);
  return result.rowCount
    ? res.json({ checklist, currentStep })
    : res.status(404).json({ error: '여행 정보를 찾을 수 없어요' });
});

module.exports = router;
