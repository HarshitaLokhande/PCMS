const config = require('../config/env');
const PolicyRule = require('../models/PolicyRule');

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

module.exports = { seedDefaultPolicy, getPolicy, refreshPolicyCache, _resetPolicyCacheForTests };
