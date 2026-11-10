const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { idParamsSchema, createDriveSchema, updateDriveSchema } = require('./driveSchemas');
const drives = require('../controllers/driveController');

const router = express.Router();

// Ownership (D83) is checked in the service through driveAccess.isDriveOwner.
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

module.exports = router;
