const path = require('node:path');
const express = require('express');
const pool = require('./db');
const trips = require('./routes/trips');
const booking = require('./routes/booking');
const helpers = require('./routes/helpers');

const app = express();
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api/trips', trips);
app.use('/api/booking', booking);
app.use('/api/helpers', helpers);

app.get('/api/health', async (_req, res) => {
  let db = false;
  try {
    if (pool) {
      await pool.query({ text: 'SELECT 1', query_timeout: 5000 });
      db = true;
    }
  } catch (error) {
    console.warn('데이터베이스 연결 확인 실패:', error.code || error.name);
  }
  res.json({ ok: true, db });
});

app.use((_req, res) => {
  res.status(404).json({ ok: false, error: '요청한 주소를 찾을 수 없어요.' });
});

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, error: '입력 형식을 확인해 주세요.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ ok: false, error: '입력 내용이 너무 길어요.' });
  }

  console.error('서버 요청 처리 오류:', error.code || error.name);
  res.status(500).json({ ok: false, error: '요청을 처리하는 중 문제가 생겼어요.' });
});

module.exports = app;
