const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const { loginLimiter } = require('../middleware/rateLimiters');
const { registerSchema, loginSchema } = require('./authSchemas');
const { register, login, me } = require('../controllers/authController');

const router = express.Router();

router.post('/register', validate({ body: registerSchema }), register);
router.post('/login', loginLimiter, validate({ body: loginSchema }), login);
router.get('/me', authenticate, me);

module.exports = router;
