const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  idParamsSchema,
  createSessionSchema,
  updateSessionSchema,
  listSessionsQuerySchema,
  attendanceBodySchema,
} = require('./trainingSchemas');
const training = require('../controllers/trainingController');

const router = express.Router();

router.post(
  '/',
  authenticate,
  requireRole('admin', 'training'),
  validate({ body: createSessionSchema }),
  training.create
);

router.get(
  '/',
  authenticate,
  requireRole('student', 'admin', 'training', 'po'),
  validate({ query: listSessionsQuerySchema }),
  training.list
);

router.patch(
  '/:id',
  authenticate,
  requireRole('admin', 'training'),
  validate({ params: idParamsSchema, body: updateSessionSchema }),
  training.update
);

router.get(
  '/:id',
  authenticate,
  requireRole('admin', 'training'),
  validate({ params: idParamsSchema }),
  training.getOne
);

router.post(
  '/:id/register',
  authenticate,
  requireRole('student'),
  validate({ params: idParamsSchema }),
  training.register
);

router.post(
  '/:id/cancel',
  authenticate,
  requireRole('student'),
  validate({ params: idParamsSchema }),
  training.cancel
);

router.patch(
  '/:id/attendance',
  authenticate,
  requireRole('admin', 'training'),
  validate({ params: idParamsSchema, body: attendanceBodySchema }),
  training.attendance
);

module.exports = router;
