const { rateLimit, MemoryStore } = require('express-rate-limit');
const { tooManyRequests } = require('../utils/AppError');

const loginStore = new MemoryStore();
const passwordResetStore = new MemoryStore();
const resumeUploadStore = new MemoryStore();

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

// Tests only: app code must never call these.
const resetLoginLimiterForTests = () => loginStore.resetAll();
const resetPasswordResetLimiterForTests = () => passwordResetStore.resetAll();
const resetResumeUploadLimiterForTests = () => resumeUploadStore.resetAll();

module.exports = {
  loginLimiter,
  passwordResetLimiter,
  resumeUploadLimiter,
  resetLoginLimiterForTests,
  resetPasswordResetLimiterForTests,
  resetResumeUploadLimiterForTests,
};
