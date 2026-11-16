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
} = require('./interviewSchemas');
const interviews = require('../controllers/interviewController');

const router = express.Router();

const managers = ['admin', 'po', 'coordinator'];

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

router.patch(
  '/panels/:id',
  authenticate,
  requireRole(...managers),
  validate({ params: idParamsSchema, body: updatePanelSchema }),
  interviews.updatePanel
);

module.exports = router;
