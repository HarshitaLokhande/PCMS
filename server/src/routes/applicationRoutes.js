const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const forbidSelfStatusChange = require('../middleware/forbidSelfStatusChange');
const { paginationQuerySchema } = require('../utils/zodHelpers');
const {
  idParamsSchema,
  withdrawBodySchema,
  reviewBodySchema,
  reviewsQuerySchema,
  changeStatusBodySchema,
  roundBodySchema,
} = require('./applicationSchemas');
const { selectBodySchema } = require('./offerSchemas');
const applications = require('../controllers/applicationController');
const offers = require('../controllers/offerController');
const { studentIdOf } = require('../services/applicationService');

const router = express.Router();

const applicationStudentId = (req) => studentIdOf(req.validated.params.id);

router.get(
  '/mine',
  authenticate,
  requireRole('student'),
  validate({ query: paginationQuerySchema }),
  applications.listMyApplications
);

// Declared before the /:id routes. Snapshot scope (D122) is checked in the service.
router.get(
  '/reviews',
  authenticate,
  requireRole('admin', 'po'),
  validate({ query: reviewsQuerySchema }),
  applications.listReviews
);

// Ownership (D121) is checked in the service.
router.post(
  '/:id/withdraw',
  authenticate,
  requireRole('student'),
  validate({ params: idParamsSchema, body: withdrawBodySchema }),
  applications.withdraw
);

router.post(
  '/:id/review',
  authenticate,
  requireRole('admin', 'po'),
  validate({ params: idParamsSchema, body: reviewBodySchema }),
  forbidSelfStatusChange(applicationStudentId),
  applications.resolveReview
);

// D135, D136: Shortlisted, InRound, Rejected. Scope and self-mutation are checked in the service.
router.patch(
  '/:id/status',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, body: changeStatusBodySchema }),
  applications.changeStatus
);

// D148, D168, D170: round attendance and results. Scope and self-mutation are checked in the service.
router.post(
  '/:id/rounds',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, body: roundBodySchema }),
  applications.recordRound
);

// D139: select creates the offer. Scope and self-mutation are checked in the service.
router.post(
  '/:id/select',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, body: selectBodySchema }),
  offers.select
);

module.exports = router;
