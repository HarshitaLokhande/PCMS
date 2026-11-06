const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const { unauthorized } = require('../utils/AppError');

const BEARER_PATTERN = /^Bearer ([^\s]+)$/;

function verifyToken(token) {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Invalid or expired token');
  }
}

const authenticate = asyncHandler(async (req, res, next) => {
  const match = BEARER_PATTERN.exec(req.get('authorization') || '');
  if (!match) throw unauthorized();

  const payload = verifyToken(match[1]);
  if (!payload || !mongoose.isValidObjectId(payload.id)) {
    throw unauthorized('Invalid or expired token');
  }

  const user = await User.findById(payload.id).lean();
  if (!user || !user.active) throw unauthorized();

  // Role comes from the database, not the token, so role changes apply immediately (D6).
  req.user = {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    departmentId: user.departmentId ? String(user.departmentId) : null,
    categoryId: user.categoryId ? String(user.categoryId) : null,
  };
  next();
});

module.exports = authenticate;
