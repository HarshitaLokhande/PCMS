const bcrypt = require('bcryptjs');
const User = require('../../src/models/User');
const { signToken } = require('../../src/services/authService');

const PASSWORD = 'Password123!';
// Low cost factor keeps tests fast; production uses the rounds in authService.
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

let counter = 0;

async function createUser(overrides = {}) {
  counter += 1;
  return User.create({
    name: `Test User ${counter}`,
    email: `test.user${counter}@college.edu`,
    passwordHash: PASSWORD_HASH,
    role: 'student',
    active: true,
    ...overrides,
  });
}

const tokenFor = (user) => signToken(user);

const authHeader = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

module.exports = { PASSWORD, createUser, tokenFor, authHeader };
