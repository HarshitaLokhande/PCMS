const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  overviewQuerySchema,
  driveListQuerySchema,
  driveIdParamsSchema,
  emptyQuerySchema,
} = require('./analyticsSchemas');
const analytics = require('../controllers/analyticsController');

const router = express.Router();

router.use(authenticate);

router.get('/overview', requireRole('admin', 'po'), validate({ query: overviewQuerySchema }), analytics.overview);
router.get(
  '/drives',
  requireRole('admin', 'po', 'coordinator'),
  validate({ query: driveListQuerySchema }),
  analytics.driveList
);
router.get(
  '/drives/:id',
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: driveIdParamsSchema }),
  analytics.driveDetail
);
router.get('/workload', requireRole('admin', 'po'), validate({ query: emptyQuerySchema }), analytics.workload);

module.exports = router;
