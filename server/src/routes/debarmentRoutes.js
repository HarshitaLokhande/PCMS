const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { idParamsSchema, listDebarmentsQuerySchema, decisionBodySchema } = require('./debarmentSchemas');
const debarments = require('../controllers/debarmentController');

const router = express.Router();

// Fixed paths before /:id (D135, D163).
router.get(
  '/',
  authenticate,
  requireRole('admin', 'po'),
  validate({ query: listDebarmentsQuerySchema }),
  debarments.listDebarments
);

router.get('/mine', authenticate, requireRole('student'), debarments.listMine);

router.post(
  '/:id/decision',
  authenticate,
  requireRole('admin', 'po'),
  validate({ params: idParamsSchema, body: decisionBodySchema }),
  debarments.decide
);

module.exports = router;
