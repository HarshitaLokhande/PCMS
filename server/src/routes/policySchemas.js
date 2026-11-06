const { z } = require('zod');
const { badRequest, notFound } = require('../utils/AppError');
const { formatZodIssues } = require('../utils/zodIssues');

// One validator per key in docs/data_model.md section 5 (D30). Kept separate from
// policyDefaults.js, which is used only by the seed (D9).
const POLICY_VALUE_SCHEMAS = Object.freeze({
  onePerOffer: z.boolean(),
  blockTrigger: z.literal('selection'),
  dreamMode: z.literal('cpcFlag'),
  maxDreamOffers: z.number().int().positive().nullable(),
  rejectedOfferStillPlaced: z.boolean(),
  companyCancelUnblocks: z.boolean(),
  internshipBlocksFullTime: z.boolean(),
  dreamAllowedDuringInternship: z.boolean(),
  offerChoiceDeadlineDays: z.number().int().min(1).max(30),
  multiOfferFallback: z.literal('earliestJoiningDate'),
  debarDrivesDefault: z.number().int().min(1).max(20),
  autoProposeDebarment: z.boolean(),
  registrationWindowDays: z.number().int().min(1).max(30),
  criteriaLockAfterPublish: z.boolean(),
  registrationReopen: z.enum(['never', 'poOnly']),
  maxActiveBacklogsDefault: z.number().int().min(0).max(20),
});

const POLICY_KEYS = Object.freeze(Object.keys(POLICY_VALUE_SCHEMAS));

const policyKeyParamsSchema = z.object({ key: z.string() });

// value is checked per key by parsePolicyValue (a missing value fails there too), so errors name the key.
const updatePolicyBodySchema = z.strictObject({
  value: z.unknown().optional(),
  reason: z.string().trim().min(1).max(500).optional(),
});

function parsePolicyValue(key, value) {
  if (!Object.hasOwn(POLICY_VALUE_SCHEMAS, key)) {
    throw notFound(`Unknown policy setting "${key}"`);
  }
  const result = POLICY_VALUE_SCHEMAS[key].safeParse(value);
  if (!result.success) {
    throw badRequest(`Invalid value for policy setting "${key}"`, formatZodIssues(result.error.issues, 'body.value'));
  }
  return result.data;
}

module.exports = { POLICY_KEYS, policyKeyParamsSchema, updatePolicyBodySchema, parsePolicyValue };
