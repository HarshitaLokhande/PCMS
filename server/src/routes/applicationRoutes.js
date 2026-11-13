const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { paginationQuerySchema } = require('../utils/zodHelpers');
const applications = require('../controllers/applicationController');

const router = express.Router();

router.get(
  '/mine',
  authenticate,
  requireRole('student'),
  validate({ query: paginationQuerySchema }),
  applications.listMyApplications
);

module.exports = router;
