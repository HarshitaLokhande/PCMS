const config = require('../config/env');
const PolicyRule = require('../models/PolicyRule');
const { audit } = require('./auditService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { notFound } = require('../utils/AppError');

const GLOBAL_SCOPE = 'global';
const DUPLICATE_KEY = 11000;

let cache = null;
let loadedAt = 0;

const isStale = () => cache === null || Date.now() - loadedAt >= config.policyCacheTtlSeconds * 1000;

const refreshPolicyCache = async () => {
  const rules = await PolicyRule.find({ scope: GLOBAL_SCOPE, active: true }).lean();
  cache = Object.fromEntries(rules.map((rule) => [rule.key, rule.value]));
  loadedAt = Date.now();
  return { ...cache };
};

const getPolicy = async () => {
  if (isStale()) return refreshPolicyCache();
  return { ...cache };
};

const listPolicy = async () => {
  const policy = await getPolicy();
  return Object.keys(policy)
    .sort()
    .map((key) => ({ key, value: policy[key] }));
};

// The value must already be validated for its key (routes/policySchemas.js, D30).
const setPolicy = async ({ key, value, actor, reason }) => {
  const rule = await PolicyRule.findOne({ key });
  if (!rule) throw notFound(`Unknown policy setting "${key}"`);
  if (rule.value === value) return { key, value };

  const before = { key, value: rule.value };
  // Saved through the model so the value validator runs (D17, D23).
  rule.value = value;
  await rule.save();
  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.POLICY_UPDATED,
    entityType: 'PolicyRule',
    entityId: rule._id,
    before,
    after: { key, value: rule.value },
    reason,
  });
  await refreshPolicyCache();
  return { key, value: rule.value };
};

const seedDefaultPolicy = async () => {
  // Required here, not at module top, so policyDefaults stays scoped to seeding.
  const POLICY_DEFAULTS = require('../config/policyDefaults');
  let inserted = 0;
  let skipped = 0;

  for (const { key, value } of POLICY_DEFAULTS) {
    if (await PolicyRule.exists({ key })) {
      skipped += 1;
      continue;
    }
    try {
      await PolicyRule.create({ key, value, scope: GLOBAL_SCOPE, active: true });
      inserted += 1;
    } catch (err) {
      if (err.code !== DUPLICATE_KEY) throw err;
      skipped += 1;
    }
  }

  await refreshPolicyCache();
  return { inserted, skipped };
};

const _resetPolicyCacheForTests = () => {
  cache = null;
  loadedAt = 0;
};

module.exports = {
  seedDefaultPolicy,
  getPolicy,
  listPolicy,
  setPolicy,
  refreshPolicyCache,
  _resetPolicyCacheForTests,
};
