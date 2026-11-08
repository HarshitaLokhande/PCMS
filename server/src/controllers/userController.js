const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const userService = require('../services/userService');

const createUser = asyncHandler(async (req, res) => {
  const { user, temporaryPassword } = await userService.createUser(req.validated.body, req.user);
  res.set('Cache-Control', 'no-store');
  return ok(res, { user, temporaryPassword }, 201);
});

const listUsers = asyncHandler(async (req, res) => {
  const { items, meta } = await userService.listUsers(req.validated.query, req.user);
  return ok(res, items, 200, meta);
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await userService.updateUser(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { user });
});

module.exports = { createUser, listUsers, updateUser };
