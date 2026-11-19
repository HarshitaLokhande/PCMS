const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const { audit } = require('./auditService');
const mailService = require('./mailService');
const logger = require('../utils/logger');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, unauthorized } = require('../utils/AppError');

const BCRYPT_ROUNDS = 10;
const INVALID_CREDENTIALS = 'Invalid email or password';
const RESET_TOKEN_BYTES = 32;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

// Compared against when the email is unknown, so that path costs the same as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-never-matches', BCRYPT_ROUNDS);

const toPublicUser = (user) => user.toJSON();

const signToken = (user) =>
  jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });

async function register({ name, email, password }) {
  if (await User.exists({ email })) {
    throw conflict('An account with this email already exists', [
      { path: 'email', message: 'Already exists' },
    ]);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.create({ name, email, passwordHash, role: 'student', active: true });
  const publicUser = toPublicUser(user);

  await audit({
    actorId: user._id,
    action: AUDIT_ACTIONS.USER_CREATED,
    entityType: 'User',
    entityId: user._id,
    after: publicUser,
  });

  return { token: signToken(user), user: publicUser };
}

async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw unauthorized(INVALID_CREDENTIALS);
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches || !user.active) {
    throw unauthorized(INVALID_CREDENTIALS);
  }

  return { token: signToken(user), user: toPublicUser(user) };
}

async function getMe(userId) {
  const user = await User.findById(userId);
  if (!user || !user.active) throw unauthorized();
  return toPublicUser(user);
}

const hashResetToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Password operations are not audited (D32, not in AUD-1).
async function requestPasswordReset(email) {
  const user = await User.findOne({ email, active: true });
  if (!user) return;

  const token = crypto.randomBytes(RESET_TOKEN_BYTES).toString('hex');
  user.resetTokenHash = hashResetToken(token);
  user.resetTokenExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await user.save();

  deliverResetToken(user.email, token);
}

// D32, D40, D239: the mail is queued, never awaited, and its failure never changes the answer.
// The token is never logged when mail is enabled; it is printed only with mail disabled in development.
function deliverResetToken(email, token) {
  try {
    if (mailService.isEnabled()) {
      const mail = mailService.buildResetMail({ token, clientOrigin: config.clientUrl });
      mailService.enqueueMail([{ to: email, subject: mail.subject, text: mail.text }]);
    } else if (config.nodeEnv === 'development') {
      logger.info(`[DEV MAIL] password reset for ${email}: ${token}`);
    }
  } catch (err) {
    logger.error('Password reset email failed:', (err && err.name) || 'Error');
  }
}

async function resetPassword({ token, password }) {
  const user = await User.findOne({
    resetTokenHash: hashResetToken(token),
    resetTokenExpires: { $gt: new Date() },
    active: true,
  }).select('+resetTokenHash');

  if (!user) throw badRequest('Invalid or expired reset token');

  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  await user.save();
}

async function changePassword({ userId, currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash +resetTokenHash');
  if (!user || !user.active) throw unauthorized();

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) throw unauthorized('Current password is incorrect');

  if (newPassword === currentPassword) {
    throw badRequest('New password must be different from the current password', [
      { path: 'body.newPassword', message: 'Must differ from the current password' },
    ]);
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  await user.save();
}

module.exports = {
  register,
  login,
  getMe,
  signToken,
  requestPasswordReset,
  resetPassword,
  changePassword,
};
