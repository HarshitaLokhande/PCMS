const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const companyService = require('../services/companyService');

const listCompanies = asyncHandler(async (req, res) => {
  const { items, meta } = await companyService.listCompanies(req.validated.query);
  return ok(res, items, 200, meta);
});

const getCompany = asyncHandler(async (req, res) => {
  const company = await companyService.getCompany(req.validated.params.id);
  return ok(res, { company });
});

const createCompany = asyncHandler(async (req, res) => {
  const company = await companyService.createCompany(req.validated.body, req.user);
  return ok(res, { company }, 201);
});

const updateCompany = asyncHandler(async (req, res) => {
  const company = await companyService.updateCompany(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { company });
});

module.exports = { listCompanies, getCompany, createCompany, updateCompany };
