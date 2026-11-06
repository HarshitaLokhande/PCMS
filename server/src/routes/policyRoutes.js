const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { policyKeyParamsSchema, updatePolicyBodySchema, parsePolicyValue } = require('./policySchemas');
const policy = require('../controllers/policyController');

const router = express.Router();

// Admin edits, PO can read (D30).
router.use(authenticate);

// Unknown keys give 404; a wrong value for a known key gives 400.
const validatePolicyValue = (req, res, next) => {
  const { params, body } = req.validated;
  body.value = parsePolicyValue(params.key, body.value);
  next();
};

router.get('/', requireRole('admin', 'po'), policy.listPolicy);
router.patch(
  '/:key',
  requireRole('admin'),
  validate({ params: policyKeyParamsSchema, body: updatePolicyBodySchema }),
  validatePolicyValue,
  policy.updatePolicy
);

module.exports = router;
