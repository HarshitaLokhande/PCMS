const { authenticateToken } = require('../services/authTokenService');
const asyncHandler = require('../utils/asyncHandler');
const { unauthorized } = require('../utils/AppError');

// D280: only the Bearer scheme with exactly one token; scheme case may be ignored.
const BEARER_PATTERN = /^Bearer ([^\s]+)$/i;

const authenticate = asyncHandler(async (req, res, next) => {
  const raw = req.headers.authorization;
  // Duplicate Authorization headers are refused (Node may join them with ", ").
  if (Array.isArray(raw) || (typeof raw === 'string' && raw.includes(','))) {
    throw unauthorized();
  }

  const match = BEARER_PATTERN.exec(req.get('authorization') || '');
  if (!match) throw unauthorized();

  const { exp: _exp, ...user } = await authenticateToken(match[1]);
  req.user = user;
  next();
});

module.exports = authenticate;
