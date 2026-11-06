const { ROLES } = require('../models/enums');
const { unauthorized, forbidden } = require('../utils/AppError');

// Must run after authenticate, which sets req.user.role from the database (D6).
function requireRole(...roles) {
  if (roles.length === 0) {
    throw new Error('requireRole needs at least one role');
  }
  const unknown = roles.filter((role) => !ROLES.includes(role));
  if (unknown.length > 0) {
    throw new Error(`requireRole got unknown role(s): ${unknown.map(String).join(', ')}`);
  }

  const allowed = new Set(roles);

  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!allowed.has(req.user.role)) {
      return next(forbidden('You do not have permission to do this'));
    }
    next();
  };
}

module.exports = requireRole;
