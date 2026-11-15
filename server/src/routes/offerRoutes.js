const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  idParamsSchema,
  changeStatusBodySchema,
  acceptBodySchema,
  declineBodySchema,
  chooseBodySchema,
  overrideBodySchema,
} = require('./offerSchemas');
const offers = require('../controllers/offerController');

const router = express.Router();

// Registered before /:id so "choose" is never read as an id (APP-9, D142).
router.post(
  '/choose',
  authenticate,
  requireRole('student'),
  validate({ body: chooseBodySchema }),
  offers.choose
);

// D161: override after fallback. Scope and self-mutation are checked in the service (D136, D28).
router.post(
  '/:id/override',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, body: overrideBodySchema }),
  offers.override
);

// D140: staff offer status. Scope and self-mutation are checked in the service (D136, D28).
router.put(
  '/:id/status',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, body: changeStatusBodySchema }),
  offers.changeStatus
);

// D28: student accept / decline are dedicated routes and are not blocked by the self-mutation guard.
router.post(
  '/:id/accept',
  authenticate,
  requireRole('student'),
  validate({ params: idParamsSchema, body: acceptBodySchema }),
  offers.accept
);

router.post(
  '/:id/decline',
  authenticate,
  requireRole('student'),
  validate({ params: idParamsSchema, body: declineBodySchema }),
  offers.decline
);

module.exports = router;
