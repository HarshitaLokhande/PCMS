const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const authService = require('../services/authService');

const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.validated.body);
  return ok(res, result, 201);
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validated.body);
  return ok(res, result);
});

const me = asyncHandler(async (req, res) => {
  const user = await authService.getMe(req.user.id);
  return ok(res, { user });
});

module.exports = { register, login, me };
