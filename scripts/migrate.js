const fs = require('node:fs/promises');
const path = require('node:path');
const pool = require('../server/db');

async function migrate() {
  if (!pool) throw new Error('DATABASE_URL이 설정되어 있지 않습니다.');

  const directory = path.join(__dirname, '..', 'db', 'migrations');
  const files = (await fs.readdir(directory))
    .filter((name) => /^\d{3}_.+\.sql$/.test(name))
    .sort();

  const client = await pool.connect();
  try {
    for (const file of files) {
      const sql = await fs.readFile(path.join(directory, file), 'utf8');
      await client.query('BEGIN');
      try {
        // Serialize migration checks and application across concurrent runs.
        await client.query('SELECT pg_advisory_xact_lock(732064328)');
        await client.query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            filename text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
          )
        `);
        const result = await client.query(
          'SELECT 1 FROM schema_migrations WHERE filename = $1',
          [file],
        );
        if (!result.rowCount) {
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        }
        await client.query('COMMIT');
        console.log(file, result.rowCount ? '이미 적용됨' : '적용 완료');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`${file} 적용 실패`, { cause: error });
      }
    }
  } finally {
    client.release();
  }
}

migrate()
  .catch((error) => {
    console.error('마이그레이션 실패:', error.message, error.cause?.code || error.code || '');
    process.exitCode = 1;
  })
  .finally(() => pool?.end());
