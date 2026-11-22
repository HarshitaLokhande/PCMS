const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const REQUIRED = ['MONGODB_URI', 'JWT_SECRET', 'CLIENT_URL'];
const MIN_JWT_SECRET_LENGTH = 32;

function read(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') return fallback;
  return value.trim();
}

function readPositiveInt(name, fallback) {
  const raw = read(name, undefined);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer.`);
  }
  return value;
}

// Optional knobs (D276): a bad value falls back to the default and never aborts start.
function readOptionalPositiveInt(name, fallback) {
  const raw = read(name, undefined);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) return fallback;
  return value;
}

const missing = REQUIRED.filter((name) => read(name, undefined) === undefined);
if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const jwtSecret = read('JWT_SECRET');
if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
  throw new Error(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`);
}

// Optional email settings (D239). They never abort the start; a bad port falls back to the default.
const readMailPort = () => {
  const value = Number(read('SMTP_PORT', ''));
  return Number.isInteger(value) && value > 0 && value <= 65535 ? value : 2525;
};

const nodeEnv = read('NODE_ENV', 'development');
const mailSettings = {
  host: read('SMTP_HOST', ''),
  port: readMailPort(),
  user: read('SMTP_USER', ''),
  pass: read('SMTP_PASS', ''),
  from: read('MAIL_FROM', ''),
};
const mail = Object.freeze({
  ...mailSettings,
  enabled:
    nodeEnv !== 'test' && Boolean(mailSettings.host && mailSettings.user && mailSettings.pass && mailSettings.from),
});

const config = Object.freeze({
  nodeEnv,
  port: readPositiveInt('PORT', 5000),
  mongodbUri: read('MONGODB_URI'),
  jwtSecret,
  jwtExpiresIn: read('JWT_EXPIRES_IN', '1d'),
  clientUrl: read('CLIENT_URL'),
  policyCacheTtlSeconds: readPositiveInt('POLICY_CACHE_TTL_SECONDS', 300),
  rateLimitMax: readOptionalPositiveInt('RATE_LIMIT_MAX', 6000),
  rateLimitWindowMinutes: readOptionalPositiveInt('RATE_LIMIT_WINDOW_MINUTES', 15),
  mail,
});

module.exports = config;
