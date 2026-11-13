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
} = require('./applicationSchemas');
const applications = require('../controllers/applicationController');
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

module.exports = router;
