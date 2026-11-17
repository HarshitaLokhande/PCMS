const { authenticateToken } = require('../services/authTokenService');
const asyncHandler = require('../utils/asyncHandler');
const { unauthorized } = require('../utils/AppError');

const BEARER_PATTERN = /^Bearer ([^\s]+)$/;

const authenticate = asyncHandler(async (req, res, next) => {
  const match = BEARER_PATTERN.exec(req.get('authorization') || '');
  if (!match) throw unauthorized();

  const { exp: _exp, ...user } = await authenticateToken(match[1]);
  req.user = user;
  next();
});

module.exports = authenticate;
