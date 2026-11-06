const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const { audit } = require('./auditService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { conflict, unauthorized } = require('../utils/AppError');

const BCRYPT_ROUNDS = 10;
const INVALID_CREDENTIALS = 'Invalid email or password';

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

module.exports = { register, login, getMe, signToken };
