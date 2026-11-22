const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const trainingService = require('../services/trainingService');

const noStore = (res) => {
  res.set('Cache-Control', 'no-store');
};

const create = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await trainingService.createSession({
    user: req.user,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, data, 201);
});

const update = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await trainingService.updateSession({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, data);
});

const list = asyncHandler(async (req, res) => {
  noStore(res);
  const { items, meta } = await trainingService.listSessions({
    user: req.user,
    query: req.validated.query,
    now: new Date(),
  });
  return ok(res, items, 200, meta);
});

const getOne = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await trainingService.getSession({
    user: req.user,
    id: req.validated.params.id,
  });
  return ok(res, data);
});

const register = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await trainingService.registerForSession({
    user: req.user,
    id: req.validated.params.id,
    now: new Date(),
  });
  return ok(res, data);
});

const cancel = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await trainingService.cancelRegistration({
    user: req.user,
    id: req.validated.params.id,
    now: new Date(),
  });
  return ok(res, data);
});

const attendance = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await trainingService.markAttendance({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, data);
});

module.exports = { create, update, list, getOne, register, cancel, attendance };
