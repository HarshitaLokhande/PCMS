const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const assignmentService = require('../services/assignmentService');

const createAssignment = asyncHandler(async (req, res) => {
  const assignment = await assignmentService.createAssignment({
    user: req.user,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, assignment, 201);
});

const updateAssignment = asyncHandler(async (req, res) => {
  const assignment = await assignmentService.updateAssignment({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, assignment);
});

const listAssignments = asyncHandler(async (req, res) => {
  const { items, meta } = await assignmentService.listAssignments({
    user: req.user,
    query: req.validated.query,
  });
  return ok(res, items, 200, meta);
});

const listMine = asyncHandler(async (req, res) => {
  const items = await assignmentService.listMyAssignments({ user: req.user });
  return ok(res, items);
});

const listCandidates = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { items } = await assignmentService.listCandidates({
    user: req.user,
    query: req.validated.query,
  });
  return ok(res, { items });
});

module.exports = {
  createAssignment,
  updateAssignment,
  listAssignments,
  listMine,
  listCandidates,
};
