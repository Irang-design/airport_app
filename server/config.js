const path = require('node:path');

require('dotenv').config({
  path: path.join(__dirname, '..', '.env'),
  quiet: true,
});

const names = [
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
  'OPENAI_EMBEDDING_MODEL',
  'DATABASE_URL',
  'DATA_GO_KR_SERVICE_KEY',
];

const config = Object.fromEntries(names.map((name) => [name, process.env[name]]));
const missing = names.filter((name) => !config[name]?.trim());

if (missing.length) {
  console.warn('설정되지 않은 환경변수:', missing.join(', '));
}

module.exports = config;
