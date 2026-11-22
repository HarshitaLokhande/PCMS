const { rateLimit, MemoryStore } = require('express-rate-limit');
const config = require('../config/env');
const { AppError, tooManyRequests } = require('../utils/AppError');

const loginStore = new MemoryStore();
const passwordResetStore = new MemoryStore();
const resumeUploadStore = new MemoryStore();
const apiStore = new MemoryStore();
const registerStore = new MemoryStore();

// Test-only overrides (D276): null means the limiter stays off in the test environment.
let apiTestLimit = null;
let registerTestLimit = null;

const RATE_LIMITED_MESSAGE = 'Too many requests. Please slow down and try again later.';

const rateLimited = (message = RATE_LIMITED_MESSAGE) =>
  new AppError(429, 'RATE_LIMITED', message, []);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  store: loginStore,
  handler: (req, res, next) => {
    next(tooManyRequests('Too many login attempts. Try again later.'));
  },
});

// One counter shared by forgot-password and reset-password; every request counts (D32).
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  store: passwordResetStore,
  handler: (req, res, next) => {
    next(tooManyRequests('Too many password reset requests. Try again later.'));
  },
});

// D253: at most 10 resume uploads per hour per authenticated student.
const resumeUploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: resumeUploadStore,
  keyGenerator: (req) => (req.user && req.user.id ? String(req.user.id) : req.ip),
  validate: { keyGeneratorIpFallback: false },
  handler: (req, res, next) => {
    next(tooManyRequests('Too many resume uploads. Try again later.'));
  },
});

// D276: every /api route except GET /api/health, per IP.
const apiLimiter = rateLimit({
  windowMs: config.rateLimitWindowMinutes * 60 * 1000,
  limit: () => (apiTestLimit != null ? apiTestLimit : config.rateLimitMax),
  standardHeaders: true,
  legacyHeaders: false,
  store: apiStore,
  skip: (req) => {
    if (config.nodeEnv === 'test' && apiTestLimit == null) return true;
    const path = req.path || '';
    return req.method === 'GET' && (path === '/health' || path === '/health/');
  },
  handler: (req, res, next) => {
    next(rateLimited());
  },
});

// D276: POST /api/auth/register only, 20 per hour per IP (small number in tests).
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: () => (registerTestLimit != null ? registerTestLimit : 20),
  standardHeaders: true,
  legacyHeaders: false,
  store: registerStore,
  skip: () => config.nodeEnv === 'test' && registerTestLimit == null,
  handler: (req, res, next) => {
    next(rateLimited('Too many registration attempts. Try again later.'));
  },
});

// Tests only: app code must never call these.
const resetLoginLimiterForTests = () => loginStore.resetAll();
const resetPasswordResetLimiterForTests = () => passwordResetStore.resetAll();
const resetResumeUploadLimiterForTests = () => resumeUploadStore.resetAll();

function enableRateLimitsForTests({ api, register } = {}) {
  if (api != null) apiTestLimit = api;
  if (register != null) registerTestLimit = register;
}

function resetRateLimitersForTests() {
  apiTestLimit = null;
  registerTestLimit = null;
  loginStore.resetAll();
  passwordResetStore.resetAll();
  resumeUploadStore.resetAll();
  apiStore.resetAll();
  registerStore.resetAll();
}

module.exports = {
  loginLimiter,
  passwordResetLimiter,
  resumeUploadLimiter,
  apiLimiter,
  registerLimiter,
  enableRateLimitsForTests,
  resetRateLimitersForTests,
  resetLoginLimiterForTests,
  resetPasswordResetLimiterForTests,
  resetResumeUploadLimiterForTests,
};
