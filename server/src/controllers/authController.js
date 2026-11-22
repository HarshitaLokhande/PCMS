const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const authService = require('../services/authService');

const FORGOT_PASSWORD_MESSAGE = 'If the account exists, a reset link has been sent.';

const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.validated.body);
  return ok(res, result, 201);
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validated.body);
  return ok(res, result);
});

const me = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const user = await authService.getMe(req.user.id);
  return ok(res, { user });
});

const forgotPassword = asyncHandler(async (req, res) => {
  await authService.requestPasswordReset(req.validated.body.email);
  return ok(res, { message: FORGOT_PASSWORD_MESSAGE });
});

const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.validated.body);
  return ok(res, { message: 'Password has been reset.' });
});

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.validated.body;
  await authService.changePassword({ userId: req.user.id, currentPassword, newPassword });
  return ok(res, { message: 'Password has been changed.' });
});

module.exports = { register, login, me, forgotPassword, resetPassword, changePassword };
