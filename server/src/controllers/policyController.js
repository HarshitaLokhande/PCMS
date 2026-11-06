const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const policyService = require('../services/policyService');

const listPolicy = asyncHandler(async (req, res) => ok(res, await policyService.listPolicy()));

const updatePolicy = asyncHandler(async (req, res) => {
  const { value, reason } = req.validated.body;
  const setting = await policyService.setPolicy({ key: req.validated.params.key, value, actor: req.user, reason });
  return ok(res, setting);
});

module.exports = { listPolicy, updatePolicy };
