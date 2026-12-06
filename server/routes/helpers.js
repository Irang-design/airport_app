const { createHash } = require('node:crypto');
const express = require('express');
const pool = require('../db');
const { generateSteps, presentStep, departureAirportName, departureTerminalName, journeyOverview } = require('../services/steps');
const { currentStepNumber, effectiveDeparture, flightIdentity, readTripFlight, readCachedTripFlight } = require('../services/trip-view');
const { replyOptions, validRequestId } = require('../services/help');
const japanGuide = require('../data/visit-japan.json');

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
      departure_airport AS "departureAirport", checklist,
      arrival_country AS "arrivalCountry", phone_type AS "phoneType", current_step AS "currentStep",
      current_step_id AS "currentStepId", completed_steps AS "completedSteps", traveler_cards AS "travelerCards",
      duty_free_purchase AS "dutyFreePurchase", japan_guide_step AS "japanGuideStep", is_demo AS "isDemo"
    FROM trip_helpers JOIN trips ON trips.id = trip_helpers.trip_id
    WHERE trip_helpers.token_hash = $1 OR trip_helpers.sms_token_hash = $1
  `, [createHash('sha256').update(token).digest('hex')]);
  if (!trip) return notFound();
  req.trip = trip;
  next();
});

router.get('/:helperToken', async (req, res) => {
  const { trip } = req;
  const lookup = req.query.cached === '1' ? readCachedTripFlight : readTripFlight;
  const [flight, { rows: requests }] = await Promise.all([
    lookup(trip),
    pool.query(`
      SELECT id, step_number AS "stepNumber", step_id AS "stepId",
        step_title AS "stepTitle", created_at AS "createdAt",
        reply_code AS "replyCode", reply_text AS "replyText",
        acknowledged_at IS NOT NULL AS processed
      FROM help_requests WHERE trip_id = $1
      ORDER BY (acknowledged_at IS NULL) DESC, created_at DESC, id DESC
    `, [trip.id]),
  ]);
  const steps = trip.travelerCards ?? generateSteps(trip, flight);
  const currentStep = currentStepNumber(trip, steps);
  const departureAt = effectiveDeparture(trip, flight);
  const card = presentStep(steps[currentStep - 1], trip.dutyFreePurchase);
  const guideStep = trip.japanGuideStep;
  const complete = new Set(trip.completedSteps);
  const { operatingFlightNumber } = flightIdentity(trip, flight);
  const changes = [flight.cancelled ? '결항' : flight.delayed && '지연', flight.gateChanged && '게이트 변경'].filter(Boolean);
  const reportedStatus = /^(?:normal|on[ -]?time|정시)$/i.test(flight.status ?? '') ? '정상' : flight.status;
  res.json({
    travelerName: trip.travelerName || '여행자',
    isDemo: trip.isDemo,
    currentStep,
    japanGuideStatus: guideStep == null ? null : guideStep === 0 ? '일본 입국 QR 준비물 확인'
      : `${guideStep}/${japanGuide.steps.length} ${japanGuide.steps[guideStep - 1].title}`,
    currentCard: card ? {
      ...card,
      mobileCheckinNotice: trip.checklist?.['mobile-checkin'] ? card.mobileCheckinNotice : undefined,
    } : null,
    journey: journeyOverview(steps, departureAt),
    completedSteps: trip.completedSteps,
    replyOptions,
    flight: {
      flightNumber: trip.flightNumber,
      operatingFlightNumber,
      departureAt,
      departureDate: trip.departureDate,
      airportName: departureAirportName(trip),
      terminal: departureTerminalName(trip, flight) || null,
      gate: flight.gate || null,
      checkinCounter: flight.checkinCounter || null,
      estimatedDepartureTime: flight.estimatedDepartureTime || null,
      locationFallback: trip.departureAirport === 'GMP' ? '공항 안내 모니터에서 확인하세요' : '확인 중',
      status: changes.join(' · ') || reportedStatus || (flight.available ? '정상' : null),
    },
    steps: steps.map(({ id, title }, index) => ({
      id, title,
      status: currentStep === index + 1 ? 'current'
        : complete.has(id) ? 'complete' : 'upcoming',
    })),
    requests: requests.map(({ id, stepNumber, stepId, stepTitle, createdAt, replyCode, replyText, processed }) => ({
      id, stepNumber, stepTitle: stepTitle ?? steps.find((step) => step.id === stepId)?.title ?? '여행 안내',
      createdAt, replyCode, replyText, processed,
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
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize replies for the same trip so a collapsed request cannot acquire a second reply.
    await client.query('SELECT trip_id FROM trip_helpers WHERE trip_id = $1 FOR UPDATE', [req.trip.id]);
    const { rows: [request] } = await client.query(`
      SELECT reply_code AS code, acknowledged_at AS acknowledged
      FROM help_requests WHERE id = $1 AND trip_id = $2
    `, [requestId, req.trip.id]);
    if (!request || (request.acknowledged && request.code !== option.code)) {
      await client.query('ROLLBACK');
      return request
        ? res.status(409).json({ error: '이미 처리된 요청이에요.' })
        : res.status(404).json({ error: '도움 요청을 찾을 수 없어요.' });
    }
    await client.query(`
      UPDATE help_requests AS pending
      SET acknowledged_at = now(),
        reply_code = CASE WHEN pending.id = selected.id THEN $3 ELSE NULL END,
        reply_text = CASE WHEN pending.id = selected.id THEN $4 ELSE NULL END
      FROM help_requests AS selected
      WHERE selected.id = $1 AND selected.trip_id = $2 AND pending.trip_id = selected.trip_id
        AND (pending.created_at, pending.id) <= (selected.created_at, selected.id)
        AND pending.acknowledged_at IS NULL
    `, [requestId, req.trip.id, option.code, option.text]);
    await client.query('COMMIT');
    return res.status(204).end();
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

module.exports = router;
