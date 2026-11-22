const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  submitExperienceSchema,
  listApprovedQuerySchema,
  listModerationQuerySchema,
  idParamsSchema,
  moderateBodySchema,
} = require('./experienceSchemas');
const experiences = require('../controllers/experienceController');

const router = express.Router();

router.post(
  '/',
  authenticate,
  requireRole('student'),
  validate({ body: submitExperienceSchema }),
  experiences.submit
);

router.get(
  '/',
  authenticate,
  requireRole('student'),
  validate({ query: listApprovedQuerySchema }),
  experiences.listApproved
);

// Fixed paths before /:id (D250, D251).
router.get('/mine', authenticate, requireRole('student'), experiences.listMine);

router.get(
  '/moderation',
  authenticate,
  requireRole('admin', 'po', 'training'),
  validate({ query: listModerationQuerySchema }),
  experiences.listModeration
);

router.patch(
  '/:id/moderation',
  authenticate,
  requireRole('admin', 'po', 'training'),
  validate({ params: idParamsSchema, body: moderateBodySchema }),
  experiences.moderate
);

module.exports = router;
