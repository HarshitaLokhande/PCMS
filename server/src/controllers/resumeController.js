const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const resumeService = require('../services/resumeService');

const noStore = (res) => {
  res.set('Cache-Control', 'no-store');
};

const upload = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await resumeService.uploadResume({
    user: req.user,
    file: req.file,
    now: new Date(),
  });
  return ok(res, data);
});

const get = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await resumeService.getResume({ user: req.user });
  return ok(res, data);
});

const confirmSkills = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await resumeService.confirmSkills({
    user: req.user,
    body: req.validated.body,
  });
  return ok(res, data);
});

const remove = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await resumeService.deleteResume({ user: req.user });
  return ok(res, data);
});

const match = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await resumeService.matchDrive({
    user: req.user,
    driveId: req.validated.query.driveId,
    now: new Date(),
  });
  return ok(res, data);
});

module.exports = { upload, get, confirmSkills, remove, match };
