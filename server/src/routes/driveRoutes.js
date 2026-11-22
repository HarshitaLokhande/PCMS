const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { csvUpload } = require('../middleware/csvUpload');
const { z } = require('zod');
const {
  idParamsSchema,
  listDrivesQuerySchema,
  createDriveSchema,
  updateDriveSchema,
  emptyBodySchema,
  applyBodySchema,
  reopenDriveSchema,
  unlockCriteriaSchema,
} = require('./driveSchemas');
const { applicantsQuerySchema } = require('./applicationSchemas');
const drives = require('../controllers/driveController');
const applications = require('../controllers/applicationController');
const offers = require('../controllers/offerController');

const router = express.Router();
const emptyQuerySchema = z.strictObject({});

const READ_ROLES = ['admin', 'po', 'coordinator', 'volunteer', 'student'];

// Visibility, assignment scope and target filtering (D87, D27) are checked in the service through driveAccess.
router.get('/', authenticate, requireRole(...READ_ROLES), validate({ query: listDrivesQuerySchema }), drives.listDrives);
router.get('/:id', authenticate, requireRole(...READ_ROLES), validate({ params: idParamsSchema }), drives.getDrive);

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

// Visibility (D87, D117) is checked in the service through driveAccess.
router.get(
  '/:id/eligibility',
  authenticate,
  requireRole('student'),
  validate({ params: idParamsSchema }),
  applications.previewEligibility
);
router.post(
  '/:id/apply',
  authenticate,
  requireRole('student'),
  validate({ params: idParamsSchema, body: applyBodySchema }),
  applications.apply
);

// Visibility (D87) and snapshot scope (D123) are checked in the service.
router.get(
  '/:id/applicants',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, query: applicantsQuerySchema }),
  applications.listDriveApplicants
);

// D154, D136: drive offers. Scope and lazy resolve live in the service.
router.get(
  '/:id/offers',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, query: emptyQuerySchema }),
  offers.listDriveOffers
);

// D172: CSV result import. Assignment and drive visibility are checked in the service
// (requireAssignment does not fit drive routes: PO uses hiddenDriveError there, not isPoInDriveScope).
router.post(
  '/:id/results/import',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema }),
  csvUpload,
  drives.importResults
);

module.exports = router;
