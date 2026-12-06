const { createHash, createHmac, randomBytes } = require('node:crypto');
const express = require('express');
const pool = require('../db');
const { generateSteps, departureAirportName, journeyOverview, formatTripDateTime } = require('../services/steps');
const { dateInSeoul, getDepartureCongestion } = require('../services/airport');
const { effectiveDeparture, currentStepNumber, flightIdentity, readTripFlight, readCachedTripFlight } = require('../services/trip-view');
const { stepHelp, hasHelper, helperPhone, japaneseStaffHelp, validRequestId } = require('../services/help');
const { answerQuestion } = require('../services/guides');
const japanGuide = require('../data/visit-japan.json');
const arrivalAirports = require('../data/arrival-airports.json');
const { validBookingImages } = require('../services/booking-photos');
const { lodgingLimits, readLodgingPhotos, romanizeLodging } = require('../services/lodging');

const router = express.Router();
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const helperLinkToken = (token) => createHmac('sha256', token).update('helper-sms-link').digest('base64url');
const helperPhoneError = '휴대폰 번호를 확인해 주세요 (예: 010-1234-5678)';

function parseTrip(body) {
  const {
    travelerName, airline, flightNumber, bookingRef, departureDate, departureTime,
    arrivalCity, arrivalCountry, arrivalDate, arrivalAirport, departureAirport = 'ICN', phoneType, helperName, helperContact,
  } = body ?? {};
  const required = [travelerName, flightNumber, arrivalCity, arrivalCountry];
  if (required.some((value) => typeof value !== 'string' || !value.trim() || value.length > 120)
    || !/^[A-Z]{2}$/i.test(arrivalCountry.trim())
    || !['ICN', 'GMP'].includes(departureAirport)
    || (departureAirport === 'GMP' && arrivalCountry.trim().toUpperCase() !== 'JP')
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
  const arrival = typeof arrivalDate === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(arrivalDate)
    ? new Date(`${arrivalDate}T00:00:00Z`) : null;

  return {
    travelerName: travelerName.trim(),
    isDemo: body.isDemo === true,
    airline: airline?.trim() || null,
    flightNumber: flightNumber.replace(/\s/g, '').toUpperCase(),
    bookingRef: bookingRef?.trim().toUpperCase() || null,
    departureDate,
    departureAirport,
    departureAt: departureTime?.trim() ? `${departureDate}T${departureTime.trim()}:00+09:00` : null,
    arrivalCity: arrivalCity.trim(),
    arrivalDate: arrival && Number.isFinite(arrival.getTime()) && arrival.toISOString().slice(0, 10) === arrivalDate ? arrivalDate : null,
    arrivalAirport: typeof arrivalAirport === 'string' && /^[A-Z]{3}$/.test(arrivalAirport) ? arrivalAirport : null,
    arrivalCountry: arrivalCountry.trim().toUpperCase(),
    phoneType,
    helperName: helperName?.trim() || null,
    helperContact: helperContact?.trim().replace(/[ -]/g, '') || null,
  };
}

const parseTripJson = express.json({ limit: '16kb' });
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/', parseTripJson, async (req, res) => {
  const contact = req.body?.helperContact;
  if (contact != null && (typeof contact !== 'string' || contact.length > 200
    || (contact.trim() && (!/^[0-9+ -]+$/.test(contact)
      || !/^(?:010[0-9]{7,8}|\+[0-9]{8,15})$/.test(contact.replace(/[ -]/g, '')))))) {
    return res.status(400).json({ error: helperPhoneError });
  }
  const trip = parseTrip(req.body);
  if (!trip) return res.status(400).json({ error: '여행 정보를 다시 확인해 주세요.' });
  if (!pool) return res.status(503).json({ error: '여행 정보를 저장할 수 없어요.' });

  const travelerToken = randomBytes(32).toString('base64url');
  const helperToken = randomBytes(32).toString('base64url');
  await pool.query(`
    WITH new_trip AS (
      INSERT INTO trips (
        traveler_name, flight_number, booking_reference, departure_at,
        arrival_city, arrival_country, phone_type, traveler_token_hash, airline, departure_date, departure_airport,
        arrival_date, arrival_airport, is_demo
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $12, $13, $14, $15, $16, $17)
      RETURNING id
    )
    INSERT INTO trip_helpers (trip_id, token_hash, helper_name, helper_contact)
    SELECT id, $9, $10, $11 FROM new_trip
  `, [
    trip.travelerName, trip.flightNumber, trip.bookingRef, trip.departureAt,
    trip.arrivalCity, trip.arrivalCountry, trip.phoneType, hashToken(travelerToken),
    hashToken(helperToken), trip.helperName, trip.helperContact, trip.airline, trip.departureDate, trip.departureAirport,
    trip.arrivalDate, trip.arrivalAirport, trip.isDemo,
  ]);
  return res.status(201).json({ travelerToken, helperToken });
});

router.param('travelerToken', async (req, res, next, token) => {
  const notFound = () => res.status(404).json({ error: '여행 정보를 찾을 수 없어요' });
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return notFound();
  if (!pool) return res.status(503).json({ error: '여행 정보를 불러올 수 없어요.' });
  const { rows: [trip] } = await pool.query(`
    SELECT trips.id, traveler_name AS "travelerName", flight_number AS "flightNumber", airline,
      booking_reference AS "bookingRef", departure_at AS "departureAt",
      to_char(departure_date, 'YYYY-MM-DD') AS "departureDate", departure_airport AS "departureAirport",
      arrival_city AS "arrivalCity", arrival_country AS "arrivalCountry",
      to_char(arrival_date, 'YYYY-MM-DD') AS "arrivalDate", arrival_airport AS "arrivalAirport",
      japan_lodging AS "japanLodging", is_demo AS "isDemo",
      phone_type AS "phoneType", checklist, current_step AS "currentStep", completed_steps AS "completedSteps",
      current_step_id AS "currentStepId", duty_free_purchase AS "dutyFreePurchase",
      helper_name AS "helperName", helper_contact AS "helperContact"
    FROM trips LEFT JOIN trip_helpers ON trip_helpers.trip_id = trips.id WHERE traveler_token_hash = $1
  `, [hashToken(token)]);
  if (!trip) return notFound();

  req.trip = trip;
  next();
});

function validLodging(lodging) {
  return lodging && typeof lodging === 'object' && !Array.isArray(lodging)
    && Object.entries(lodgingLimits).every(([key, limit]) =>
      typeof lodging[key] === 'string' && lodging[key].length <= limit);
}

router.post('/:travelerToken/japan-guide/lodging-photos',
  express.json({ limit: 4_000_000, inflate: false }), async (req, res) => {
    const images = req.body?.images;
    req.body = undefined;
    if (req.trip.arrivalCountry !== 'JP') return res.sendStatus(404);
    if (!validBookingImages(images, 2)) return res.status(400).json({ error: '숙소 예약 사진을 최대 2장까지 골라 주세요.' });
    try {
      res.json(await readLodgingPhotos(images));
    } catch {
      res.status(502).json({ error: '사진을 읽지 못했어요. 다시 시도해 주세요.' });
    } finally {
      images.length = 0;
    }
  });

router.use(parseTripJson);
router.post('/:travelerToken/japan-guide/lodging-romanize', async (req, res) => {
  if (req.trip.arrivalCountry !== 'JP') return res.sendStatus(404);
  if (!validLodging(req.body)) return res.status(400).json({ error: '숙소 정보를 확인해 주세요.' });
  try {
    return res.json(await romanizeLodging(req.body));
  } catch {
    return res.status(502).json({ error: '영문으로 바꾸지 못했어요. 다시 시도해 주세요.' });
  }
});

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
  const departureAt = effectiveDeparture(trip, flight);
  const untilDeparture = departureAt ? departureAt.getTime() - now.getTime() : NaN;
  const congestion = trip.departureAirport === 'GMP' ? null
    : untilDeparture >= 0 && untilDeparture <= 4 * 60 * 60 * 1000 && trip.departureDate === dateInSeoul(now)
    ? await getDepartureCongestion(flight.terminal, now)
    : { pending: departureAt ? untilDeparture > 0 : trip.departureDate >= dateInSeoul(now) };
  const steps = generateSteps({ ...trip, departureAt }, { ...flight, congestion });
  const cards = steps.map(({ id, group, title, say, highlight, extraHighlight, purchase, mobileCheckinNotice }) =>
    ({ id, group, title, say, highlight, extraHighlight, purchase, mobileCheckinNotice }));
  await pool.query(`
    UPDATE trips SET traveler_cards = $2 WHERE id = $1 AND traveler_cards IS DISTINCT FROM $2::jsonb
  `, [trip.id, JSON.stringify(cards)]);
  const flightAlerts = [];
  if (flight.cancelled) flightAlerts.push(`${trip.flightNumber} 항공편이 결항됐어요.`);
  else if (flight.delayed) flightAlerts.push(`${trip.flightNumber} 항공편이 지연됐어요.`);
  if (flight.estimatedDepartureTime && flight.estimatedDepartureTime !== flight.departureTime) {
    flightAlerts.push(`출발 시각이 ${flight.estimatedDepartureTime}로 변경됐어요.`);
  }
  if (flight.gateChanged) {
    flightAlerts.push(flight.gate
      ? `탑승 게이트가 ${flight.gate}번으로 바뀌었어요.`
      : '탑승 게이트가 바뀌었어요. 공항 전광판을 확인하세요.');
  }
  const { operatingFlightNumber, airline } = flightIdentity(trip, flight);
  const arrivalAirport = trip.arrivalAirport?.trim().toUpperCase()
    || flight.destinationCode?.trim().toUpperCase() || null;
  const arrivalAirportDetails = arrivalAirports.find(({ code }) => code === arrivalAirport);
  const firstInitial = Array.from(trip.travelerName ?? '')[0];
  res.json({
    steps: steps.map((step) => ({ ...step, help: stepHelp(trip, flight, step) })),
    checklist: trip.checklist,
    airportName: departureAirportName(trip),
    journey: journeyOverview(steps, departureAt),
    journeyDate: formatTripDateTime(trip.departureDate),
    completedSteps: trip.completedSteps,
    japanGuide: trip.arrivalCountry === 'JP' ? {
      ...japanGuide,
      arrivalDate: trip.arrivalDate,
      arrivalAirport,
      arrivalAirportName: arrivalAirportDetails?.name ?? null,
      arrivalAirportEnglishName: arrivalAirportDetails?.englishName ?? null,
      airline: airline || (operatingFlightNumber === trip.flightNumber ? trip.airline : null),
      flightNumber: operatingFlightNumber,
      codeshare: operatingFlightNumber !== trip.flightNumber,
      lodging: trip.japanLodging,
    } : null,
    practice: {
      airline: airline || trip.airline || '',
      flightNumber: operatingFlightNumber,
      destination: trip.arrivalCity || '',
      maskedTravelerName: firstInitial ? `${firstInitial}**` : '여행자',
      codeshare: operatingFlightNumber !== trip.flightNumber,
    },
    dutyFreePurchase: trip.dutyFreePurchase,
    currentStep: currentStepNumber(trip, steps),
    canNotifyHelper: hasHelper(trip),
    isDemo: trip.isDemo,
    flightAlerts,
  });
});

router.post('/:travelerToken/japan-guide', async (req, res) => {
  if (req.trip.arrivalCountry !== 'JP') return res.sendStatus(404);
  const { step, lodging, complete } = req.body ?? {};
  if ((step !== undefined && step !== null && (!Number.isInteger(step) || step < 0 || step > japanGuide.steps.length))
    || (complete !== undefined && complete !== true)
    || (lodging !== undefined && !validLodging(lodging))) {
    return res.status(400).json({ error: '입력 내용을 확인해 주세요.' });
  }
  const savedLodging = lodging && Object.fromEntries(Object.keys(lodgingLimits).map((key) => [key, lodging[key].trim()]));
  const result = await pool.query(`
    UPDATE trips SET
      japan_guide_step = CASE WHEN $5::boolean THEN NULL WHEN $2::boolean THEN $3::smallint ELSE japan_guide_step END,
      japan_lodging = COALESCE($4::jsonb, japan_lodging),
      checklist = CASE WHEN $5::boolean THEN jsonb_set(checklist, '{entry}', 'true') ELSE checklist END
    WHERE id = $1 AND (NOT $5::boolean OR japan_guide_step = $6)
    RETURNING japan_lodging AS lodging, checklist
  `, [req.trip.id, step !== undefined, step ?? null, savedLodging ? JSON.stringify(savedLodging) : null,
    complete === true, japanGuide.steps.length]);
  if (!result.rowCount) return res.status(409).json({ error: 'QR 받기 단계까지 진행해 주세요.' });
  res.json(result.rows[0]);
});

router.post('/:travelerToken/ask', async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 500) {
    return res.status(400).json({ error: '질문을 500자 이내로 입력해 주세요.' });
  }
  try {
    return res.json(await answerQuestion(req.trip, question));
  } catch {
    return res.status(502).json({ error: '답을 불러오지 못했어요. 다시 시도해 주세요.' });
  }
});

router.post('/:travelerToken/help/:stepId/translation', async (req, res) => {
  const { trip } = req;
  const flight = await readCachedTripFlight(trip);
  const step = generateSteps(trip, flight).find(({ id }) => id === req.params.stepId);
  if (!step || step.phase !== '도착해서' || trip.arrivalCountry !== 'JP') {
    return res.status(404).json({ error: '번역할 안내를 찾을 수 없어요.' });
  }
  const { korean } = stepHelp(trip, flight, step);
  return res.json({ korean, japanese: await japaneseStaffHelp(korean) });
});

router.post('/:travelerToken/helper-link', async (req, res) => {
  const { trip } = req;
  if (!hasHelper(trip)) return res.sendStatus(404);
  const token = helperLinkToken(req.params.travelerToken);
  await pool.query(`
    UPDATE trip_helpers SET sms_token_hash = $2
    WHERE trip_id = $1 AND sms_token_hash IS DISTINCT FROM $2
  `, [trip.id, hashToken(token)]);
  res.json({
    token, helperName: trip.helperName, phone: helperPhone(trip.helperContact),
    travelerName: trip.travelerName, departureDate: trip.departureDate, arrivalCountry: trip.arrivalCountry,
  });
});

router.post('/:travelerToken/help-requests', async (req, res) => {
  const { trip } = req;
  if (!hasHelper(trip)) return res.status(404).json({ error: '등록된 도우미가 없어요.' });
  const flight = await readCachedTripFlight(trip);
  const steps = generateSteps(trip, flight);
  const { stepId, stepNumber } = req.body ?? {};
  const number = stepNumber ?? currentStepNumber(trip, steps);
  if (!Number.isInteger(number) || number < 1) {
    return res.status(400).json({ error: '도움을 요청할 여행 단계를 찾을 수 없어요.' });
  }
  let step = steps[number - 1];
  if (stepId && step?.id !== stepId && trip.departureAirport !== 'GMP') {
    // The traveler card may still reflect the shuttle layout from an earlier airport lookup.
    const alternative = steps.some(({ id }) => id === 'shuttle-train')
      ? generateSteps(trip)
      : generateSteps(trip, { terminal: '제1여객터미널', gate: '101' });
    step = alternative[number - 1]?.id === stepId ? alternative[number - 1] : null;
  }
  if (!step || (stepId && step.id !== stepId)) {
    return res.status(400).json({ error: '도움을 요청할 여행 단계를 찾을 수 없어요.' });
  }
  const phone = helperPhone(trip.helperContact);
  // Existing helper links are hashed. Derive a separate helper credential from the authorized traveler link.
  const smsHelperToken = phone ? helperLinkToken(req.params.travelerToken) : null;
  await pool.query(`
    WITH sms_link AS (
      UPDATE trip_helpers SET sms_token_hash = $5
      WHERE trip_id = $1 AND $5::text IS NOT NULL AND sms_token_hash IS DISTINCT FROM $5
    )
    INSERT INTO help_requests (trip_id, step_number, step_id, step_title)
    VALUES ($1, $2, $3, $4)
  `, [trip.id, number, step.id, step.title, smsHelperToken ? hashToken(smsHelperToken) : null]);
  return res.status(201).json({ helperName: trip.helperName, phone, smsHelperToken });
});

router.get('/:travelerToken/help-requests', async (req, res) => {
  const { trip } = req;
  const { rows } = await pool.query(`
    SELECT id, step_id AS "stepId", reply_code AS code, reply_text AS text
    FROM help_requests
    WHERE trip_id = $1 AND (
      acknowledged_at IS NULL OR (reply_code IS NOT NULL AND reply_seen_at IS NULL)
    )
    ORDER BY acknowledged_at, id
  `, [trip.id]);
  res.json({
    helperName: trip.helperName,
    waiting: rows.some(({ code }) => !code),
    replies: rows.filter(({ code }) => code),
  });
});

router.post('/:travelerToken/help-requests/:requestId/seen', async (req, res) => {
  const { requestId } = req.params;
  if (!validRequestId(requestId)) return res.status(404).json({ error: '답장을 찾을 수 없어요.' });
  const result = await pool.query(`
    UPDATE help_requests SET reply_seen_at = COALESCE(reply_seen_at, now())
    WHERE id = $1 AND trip_id = $2 AND reply_code IS NOT NULL
  `, [requestId, req.trip.id]);
  if (!result.rowCount) return res.status(404).json({ error: '답장을 찾을 수 없어요.' });
  return res.status(204).end();
});

router.post('/:travelerToken/progress', async (req, res) => {
  const { currentStep, currentStepId, checklist, completedStepId, dutyFreePurchase } = req.body ?? {};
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
  const shuttleSteps = currentStepId === undefined || trip.departureAirport === 'GMP' ? []
    : generateSteps(trip, { terminal: '제1여객터미널', gate: '101' });
  const shuttleId = shuttleSteps.length ? idAtStep(shuttleSteps) : undefined;
  const savedId = currentStepId ?? plainId;
  if (!savedId || (savedId !== plainId && savedId !== shuttleId)) {
    return res.status(400).json({ error: '진행 상태를 다시 확인해 주세요.' });
  }
  const completedId = completedStepId && [steps, shuttleSteps].some((cards) =>
    idAtStep(cards) === savedId && cards[currentStep - 2]?.id === completedStepId)
    ? completedStepId : null;
  if (dutyFreePurchase !== undefined && (typeof dutyFreePurchase !== 'boolean'
    || (dutyFreePurchase ? savedId !== 'duty-free' : completedId !== 'duty-free'))) {
    return res.status(400).json({ error: '면세품 선택을 다시 확인해 주세요.' });
  }

  const result = await pool.query(`
    UPDATE trips
    SET checklist = $1, current_step = $2, current_step_id = $3,
      completed_steps = CASE WHEN $5::text IS NOT NULL AND NOT ($5 = ANY(completed_steps))
        THEN array_append(completed_steps, $5) ELSE completed_steps END,
      duty_free_purchase = COALESCE($6::boolean, duty_free_purchase)
    WHERE id = $4
    RETURNING duty_free_purchase AS "dutyFreePurchase", completed_steps AS "completedSteps"
  `, [JSON.stringify(checklist), currentStep, savedId, trip.id, completedId, dutyFreePurchase ?? null]);
  return result.rowCount
    ? res.json({ checklist, currentStep, ...result.rows[0] })
    : res.status(404).json({ error: '여행 정보를 찾을 수 없어요' });
});

module.exports = router;
