const { Pool } = require('pg');
const { DATABASE_URL } = require('./config');

const pool = DATABASE_URL?.trim()
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: true },
      connectionTimeoutMillis: 5000,
    })
  : null;

pool?.on('error', (error) => {
  console.error('유휴 데이터베이스 연결 오류:', error.code || error.name);
});

module.exports = pool;
