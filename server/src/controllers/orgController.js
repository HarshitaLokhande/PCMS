const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const orgService = require('../services/orgService');

const listDepartments = asyncHandler(async (req, res) =>
  ok(res, await orgService.listDepartments(req.validated.query))
);

const createDepartment = asyncHandler(async (req, res) => {
  const department = await orgService.createDepartment(req.validated.body, req.user);
  return ok(res, { department }, 201);
});

const updateDepartment = asyncHandler(async (req, res) => {
  const department = await orgService.updateDepartment(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { department });
});

const listCategories = asyncHandler(async (req, res) =>
  ok(res, await orgService.listCategories(req.validated.query))
);

const createCategory = asyncHandler(async (req, res) => {
  const category = await orgService.createCategory(req.validated.body, req.user);
  return ok(res, { category }, 201);
});

const updateCategory = asyncHandler(async (req, res) => {
  const category = await orgService.updateCategory(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { category });
});

const listProgrammes = asyncHandler(async (req, res) =>
  ok(res, await orgService.listProgrammes(req.validated.query))
);

const createProgramme = asyncHandler(async (req, res) => {
  const programme = await orgService.createProgramme(req.validated.body, req.user);
  return ok(res, { programme }, 201);
});

const updateProgramme = asyncHandler(async (req, res) => {
  const programme = await orgService.updateProgramme(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { programme });
});

module.exports = {
  listDepartments,
  createDepartment,
  updateDepartment,
  listCategories,
  createCategory,
  updateCategory,
  listProgrammes,
  createProgramme,
  updateProgramme,
};
