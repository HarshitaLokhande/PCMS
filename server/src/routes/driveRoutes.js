const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  idParamsSchema,
  createDriveSchema,
  updateDriveSchema,
  emptyBodySchema,
  reopenDriveSchema,
  unlockCriteriaSchema,
} = require('./driveSchemas');
const drives = require('../controllers/driveController');

const router = express.Router();

// Ownership (D83) is checked in the service through driveAccess.
router.post(
  '/',
  authenticate,
  requireRole('admin', 'po'),
  validate({ body: createDriveSchema }),
  drives.createDrive
);
router.patch(
  '/:id',
  authenticate,
  requireRole('admin', 'po'),
  validate({ params: idParamsSchema, body: updateDriveSchema }),
  drives.updateDrive
);

const lifecycleRoutes = [
  ['publish', emptyBodySchema, drives.publishDrive],
  ['close', emptyBodySchema, drives.closeDrive],
  ['reopen', reopenDriveSchema, drives.reopenDrive],
  ['unlock-criteria', unlockCriteriaSchema, drives.unlockCriteria],
  ['lock-criteria', emptyBodySchema, drives.lockCriteria],
  ['complete', emptyBodySchema, drives.completeDrive],
];
for (const [action, body, handler] of lifecycleRoutes) {
  router.post(
    `/:id/${action}`,
    authenticate,
    requireRole('admin', 'po'),
    validate({ params: idParamsSchema, body }),
    handler
  );
}

module.exports = router;
