const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const { unauthorized } = require('../utils/AppError');

/**
 * Verify an HS256 JWT and load the active user.
 * Returns the same shape as req.user plus the token's exp (seconds), or throws.
 */
async function authenticateToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Invalid or expired token');
  }

  if (!payload || !mongoose.isValidObjectId(payload.id)) {
    throw unauthorized('Invalid or expired token');
  }

  const user = await User.findById(payload.id).lean();
  if (!user || !user.active) throw unauthorized();

  // Role comes from the database, not the token, so role changes apply immediately (D6).
  return {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    departmentId: user.departmentId ? String(user.departmentId) : null,
    categoryId: user.categoryId ? String(user.categoryId) : null,
    exp: payload.exp,
  };
}

module.exports = { authenticateToken };
