const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  idParamsSchema,
  createRoundSchema,
  updateRoundSchema,
  listRoundsQuerySchema,
  createPanelSchema,
  updatePanelSchema,
  listPanelsQuerySchema,
  driveIdParamsSchema,
  addEntriesBodySchema,
  removeEntryBodySchema,
  updateStatusBodySchema,
} = require('./interviewSchemas');
const interviews = require('../controllers/interviewController');
const queue = require('../controllers/queueController');

const router = express.Router();

const managers = ['admin', 'po', 'coordinator'];
const boardRoles = ['admin', 'po', 'coordinator', 'volunteer'];

router.post(
  '/rounds',
  authenticate,
  requireRole(...managers),
  validate({ body: createRoundSchema }),
  interviews.createRound
);

router.get(
  '/rounds',
  authenticate,
  requireRole(...managers),
  validate({ query: listRoundsQuerySchema }),
  interviews.listRounds
);

router.patch(
  '/rounds/:id',
  authenticate,
  requireRole(...managers),
  validate({ params: idParamsSchema, body: updateRoundSchema }),
  interviews.updateRound
);

router.post(
  '/panels',
  authenticate,
  requireRole(...managers),
  validate({ body: createPanelSchema }),
  interviews.createPanel
);

router.get(
  '/panels',
  authenticate,
  requireRole(...managers),
  validate({ query: listPanelsQuerySchema }),
  interviews.listPanels
);

// Fixed board/entry paths before /panels/:id so they are not shadowed later.
router.post(
  '/panels/:id/entries',
  authenticate,
  requireRole(...managers),
  validate({ params: idParamsSchema, body: addEntriesBodySchema }),
  queue.addEntries
);

router.get(
  '/panels/:id/board',
  authenticate,
  requireRole(...boardRoles),
  validate({ params: idParamsSchema }),
  queue.getPanelBoard
);

router.patch(
  '/panels/:id',
  authenticate,
  requireRole(...managers),
  validate({ params: idParamsSchema, body: updatePanelSchema }),
  interviews.updatePanel
);

router.get(
  '/drives/:driveId/board',
  authenticate,
  requireRole(...boardRoles),
  validate({ params: driveIdParamsSchema }),
  queue.getDriveBoard
);

router.get('/mine', authenticate, requireRole('student'), queue.listMyInterviews);

router.post(
  '/entries/:id/remove',
  authenticate,
  requireRole(...managers),
  validate({ params: idParamsSchema, body: removeEntryBodySchema }),
  queue.removeEntry
);

router.patch(
  '/entries/:id/status',
  authenticate,
  requireRole(...boardRoles),
  validate({ params: idParamsSchema, body: updateStatusBodySchema }),
  queue.updateStatus
);

module.exports = router;
