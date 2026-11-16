const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const interviewService = require('../services/interviewService');

const createRound = asyncHandler(async (req, res) => {
  const round = await interviewService.createRound({
    user: req.user,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, round, 201);
});

const updateRound = asyncHandler(async (req, res) => {
  const round = await interviewService.updateRound({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, round);
});

const listRounds = asyncHandler(async (req, res) => {
  const result = await interviewService.listRounds({
    user: req.user,
    query: req.validated.query,
  });
  return ok(res, result);
});

const createPanel = asyncHandler(async (req, res) => {
  const panel = await interviewService.createPanel({
    user: req.user,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, panel, 201);
});

const updatePanel = asyncHandler(async (req, res) => {
  const panel = await interviewService.updatePanel({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, panel);
});

const listPanels = asyncHandler(async (req, res) => {
  const result = await interviewService.listPanels({
    user: req.user,
    query: req.validated.query,
  });
  return ok(res, result);
});

module.exports = {
  createRound,
  updateRound,
  listRounds,
  createPanel,
  updatePanel,
  listPanels,
};
