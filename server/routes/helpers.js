const { createHash } = require('node:crypto');
const express = require('express');
const pool = require('../db');
const { generateSteps } = require('../services/steps');
const { getFlightInfo, getCachedFlightInfo } = require('../services/airport');
const { currentStepNumber, effectiveDeparture, flightIdentity } = require('../services/trip-view');
const { replyOptions, validRequestId } = require('../services/help');

const router = express.Router();
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.param('helperToken', async (req, res, next, token) => {
  const notFound = () => res.status(404).json({ error: '여행 정보를 찾을 수 없어요.' });
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return notFound();
  if (!pool) return res.status(503).json({ error: '여행 정보를 불러올 수 없어요.' });
  const { rows: [trip] } = await pool.query(`
    SELECT trips.id, traveler_name AS "travelerName", flight_number AS "flightNumber", airline,
      departure_at AS "departureAt", to_char(departure_date, 'YYYY-MM-DD') AS "departureDate",
      arrival_country AS "arrivalCountry", phone_type AS "phoneType", current_step AS "currentStep",
      current_step_id AS "currentStepId", completed_steps AS "completedSteps", traveler_cards AS "travelerCards"
    FROM trip_helpers JOIN trips ON trips.id = trip_helpers.trip_id
    WHERE trip_helpers.token_hash = $1
  `, [createHash('sha256').update(token).digest('hex')]);
  if (!trip) return notFound();
  req.trip = trip;
  next();
});

router.get('/:helperToken', async (req, res) => {
  const { trip } = req;
  const lookup = req.query.cached === '1' ? getCachedFlightInfo : getFlightInfo;
  const [flight, { rows: requests }] = await Promise.all([
    lookup(trip.flightNumber, trip.departureDate),
    pool.query(`
      SELECT id, step_number AS "stepNumber", step_id AS "stepId",
        step_title AS "stepTitle", created_at AS "createdAt",
        reply_code AS "replyCode", reply_text AS "replyText"
      FROM help_requests WHERE trip_id = $1 AND (acknowledged_at IS NULL OR reply_code IS NOT NULL)
      ORDER BY (acknowledged_at IS NULL) DESC, created_at DESC, id DESC
    `, [trip.id]),
  ]);
  const steps = trip.travelerCards ?? generateSteps(trip, flight);
  const currentStep = currentStepNumber(trip, steps);
  const complete = new Set(trip.completedSteps);
  const { operatingFlightNumber } = flightIdentity(trip, flight);
  const changes = [flight.delayed && '지연', flight.gateChanged && '게이트 변경'].filter(Boolean);
  const reportedStatus = /^(?:normal|on[ -]?time|정시)$/i.test(flight.status ?? '') ? '정상' : flight.status;
  res.json({
    travelerName: trip.travelerName || '여행자',
    currentStep,
    currentCard: steps[currentStep - 1] ?? null,
    replyOptions,
    flight: {
      flightNumber: trip.flightNumber,
      operatingFlightNumber,
      departureAt: effectiveDeparture(trip, flight),
      departureDate: trip.departureDate,
      terminal: flight.terminal || null,
      gate: flight.gate || null,
      status: changes.join(' · ') || reportedStatus || (flight.available ? '정상' : null),
    },
    steps: steps.map(({ id, title }, index) => ({
      id, title,
      status: currentStep === index + 1 ? 'current'
        : complete.has(id) || index + 1 < currentStep ? 'complete' : 'upcoming',
    })),
    requests: requests.map(({ id, stepNumber, stepId, stepTitle, createdAt, replyCode, replyText }) => ({
      id, stepNumber, stepTitle: stepTitle ?? steps.find((step) => step.id === stepId)?.title ?? '여행 안내',
      createdAt, replyCode, replyText,
    })),
  });
});

router.post('/:helperToken/requests/:requestId/reply', express.json({ limit: '4kb' }), async (req, res) => {
  const { requestId } = req.params;
  if (!validRequestId(requestId)) {
    return res.status(404).json({ error: '도움 요청을 찾을 수 없어요.' });
  }
  const option = replyOptions.find(({ code }) => code === req.body?.code);
  if (!option) return res.status(400).json({ error: '답장을 선택해 주세요.' });
  const { rows: [request] } = await pool.query(`
    UPDATE help_requests SET acknowledged_at = COALESCE(acknowledged_at, now()),
      reply_code = COALESCE(reply_code, $3), reply_text = COALESCE(reply_text, $4)
    WHERE id = $1 AND trip_id = $2
    RETURNING reply_code AS code
  `, [requestId, req.trip.id, option.code, option.text]);
  if (!request) return res.status(404).json({ error: '도움 요청을 찾을 수 없어요.' });
  if (request.code !== option.code) return res.status(409).json({ error: '이미 답장한 요청이에요.' });
  return res.status(204).end();
});

module.exports = router;
