const express = require('express');
const { parseBooking, lookupDepartureTime } = require('../services/booking');

const router = express.Router();
router.post('/parse', express.json({ limit: '96kb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 12_000) {
    return res.status(400).json({ error: '예약 확인 메일 내용을 12,000자 이내로 붙여넣어 주세요.' });
  }

  try {
    return res.json(await parseBooking(text));
  } catch {
    return res.status(502).json({ error: '예약 정보를 정리하지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
  }
});

router.post('/departure-time', express.json({ limit: '4kb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { flightNumber, departureDate, departureAirport } = req.body ?? {};
  res.json(await lookupDepartureTime(flightNumber, departureDate, { retryMissingTime: true, departureAirport }));
});

module.exports = router;
