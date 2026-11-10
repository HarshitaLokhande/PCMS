const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

// D86: actor of automatic actions. Inactive, so it can never log in or reset a password.
const SYSTEM_EMAIL = 'system@pcms.internal';
const BCRYPT_ROUNDS = 10;
const DUPLICATE_KEY = 11000;

const findSystemUser = () => User.findOne({ email: SYSTEM_EMAIL }).select('_id').lean();

// Not cached: the user may be removed between calls (tests empty the database).
async function getSystemUserId() {
  const existing = await findSystemUser();
  if (existing) return existing._id;

  const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), BCRYPT_ROUNDS);
  try {
    const user = await User.create({ name: 'System', email: SYSTEM_EMAIL, role: 'admin', active: false, passwordHash });
    return user._id;
  } catch (err) {
    if (err.code !== DUPLICATE_KEY) throw err;
    const created = await findSystemUser();
    if (!created) throw err;
    return created._id;
  }
}

module.exports = { SYSTEM_EMAIL, getSystemUserId };
