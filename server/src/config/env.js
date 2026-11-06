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

const missing = REQUIRED.filter((name) => read(name, undefined) === undefined);
if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const jwtSecret = read('JWT_SECRET');
if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
  throw new Error(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`);
}

const config = Object.freeze({
  nodeEnv: read('NODE_ENV', 'development'),
  port: readPositiveInt('PORT', 5000),
  mongodbUri: read('MONGODB_URI'),
  jwtSecret,
  jwtExpiresIn: read('JWT_EXPIRES_IN', '1d'),
  clientUrl: read('CLIENT_URL'),
  policyCacheTtlSeconds: readPositiveInt('POLICY_CACHE_TTL_SECONDS', 300),
});

module.exports = config;
