const express = require('express');
const { parseBooking, lookupDepartureTime } = require('../services/booking');

const router = express.Router();
const noPhotoBooking = '사진에서 예약 정보를 찾지 못했어요. 더 밝게 다시 찍거나, 글자 붙여넣기를 이용해 주세요.';

router.post('/parse-photos', express.json({ limit: 4_000_000, inflate: false }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const images = req.body?.images;
  req.body = undefined;
  if (!Array.isArray(images) || images.length < 1 || images.length > 3
    || images.some((image) => typeof image !== 'string'
      || !image.startsWith('data:image/jpeg;base64,/9j/')
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.slice('data:image/jpeg;base64,'.length)))) {
    return res.status(400).json({ error: '예약 사진을 최대 3장까지 다시 골라 주세요.' });
  }
  try {
    const booking = await parseBooking(null, images);
    if (!booking) return res.status(422).json({ error: noPhotoBooking });
    return res.json(booking);
  } catch {
    return res.status(502).json({ error: '사진을 읽지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
  } finally {
    images.length = 0;
  }
});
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
