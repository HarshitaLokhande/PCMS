const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const sessionService = require('../services/sessionService');

const listSessions = asyncHandler(async (req, res) => ok(res, await sessionService.listSessions()));

const createSession = asyncHandler(async (req, res) => {
  const session = await sessionService.createSession(req.validated.body, req.user);
  return ok(res, { session }, 201);
});

const updateSession = asyncHandler(async (req, res) => {
  const session = await sessionService.updateSession(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { session });
});

module.exports = { listSessions, createSession, updateSession };
