const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { idParamsSchema, createSessionSchema, updateSessionSchema } = require('./sessionSchemas');
const sessions = require('../controllers/sessionController');

const router = express.Router();

// No DELETE route: a session is deactivated with active:false (D29).
router.use(authenticate);

const adminOnly = requireRole('admin');

router.get('/', sessions.listSessions);
router.post('/', adminOnly, validate({ body: createSessionSchema }), sessions.createSession);
router.patch(
  '/:id',
  adminOnly,
  validate({ params: idParamsSchema, body: updateSessionSchema }),
  sessions.updateSession
);

module.exports = router;
