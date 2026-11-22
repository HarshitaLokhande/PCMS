const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const { loginLimiter, passwordResetLimiter, registerLimiter } = require('../middleware/rateLimiters');
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} = require('./authSchemas');
const {
  register,
  login,
  me,
  forgotPassword,
  resetPassword,
  changePassword,
} = require('../controllers/authController');

const router = express.Router();

router.post('/register', registerLimiter, validate({ body: registerSchema }), register);
router.post('/login', loginLimiter, validate({ body: loginSchema }), login);
router.get('/me', authenticate, me);
router.post(
  '/forgot-password',
  passwordResetLimiter,
  validate({ body: forgotPasswordSchema }),
  forgotPassword
);
router.post(
  '/reset-password',
  passwordResetLimiter,
  validate({ body: resetPasswordSchema }),
  resetPassword
);
router.post(
  '/change-password',
  loginLimiter,
  authenticate,
  validate({ body: changePasswordSchema }),
  changePassword
);

module.exports = router;
