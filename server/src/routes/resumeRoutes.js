const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { pdfUpload } = require('../middleware/pdfUpload');
const { resumeUploadLimiter } = require('../middleware/rateLimiters');
const { confirmSkillsSchema, matchQuerySchema } = require('./resumeSchemas');
const resume = require('../controllers/resumeController');

const router = express.Router();

// Fixed paths only (no /:id). Authenticate before the upload limiter so the key is the user id.
router.post(
  '/',
  authenticate,
  requireRole('student'),
  resumeUploadLimiter,
  ...pdfUpload,
  resume.upload
);

router.get('/', authenticate, requireRole('student'), resume.get);

router.put(
  '/skills',
  authenticate,
  requireRole('student'),
  validate({ body: confirmSkillsSchema }),
  resume.confirmSkills
);

router.delete('/', authenticate, requireRole('student'), resume.remove);

router.get(
  '/match',
  authenticate,
  requireRole('student'),
  validate({ query: matchQuerySchema }),
  resume.match
);

module.exports = router;
