const { rateLimit, MemoryStore } = require('express-rate-limit');
const { tooManyRequests } = require('../utils/AppError');

const loginStore = new MemoryStore();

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

// Tests only: app code must never call this.
const resetLoginLimiterForTests = () => loginStore.resetAll();

module.exports = { loginLimiter, resetLoginLimiterForTests };
