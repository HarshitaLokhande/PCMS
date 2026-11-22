const { z } = require('zod');
const { DRIVE_LEVELS, DRIVE_STATUSES } = require('../models/enums');
const { objectIdSchema, paginationQuerySchema, dateTimeField } = require('../utils/zodHelpers');
const { parseDateToUtc } = require('../utils/dates');

const MAX_TARGETS = 20;
const MAX_SKILLS = 30;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

const TWO_DECIMALS_PATTERN = /^\d+(\.\d{1,2})?$/;
const hasAtMostTwoDecimals = (value) => TWO_DECIMALS_PATTERN.test(String(value));
const TWO_DECIMALS = { error: 'At most 2 decimal places' };

const DRIVE_DATE_MESSAGE = 'Enter a date, for example 2026-11-25 or 2026-11-25T09:30:00+05:30';

// driveDate may be date-only (midnight IST); deadlines use dateTimeField, which rejects date-only values (D80).
const driveDateField = z.string({ error: DRIVE_DATE_MESSAGE }).transform((value, ctx) => {
  try {
    return parseDateToUtc(value);
  } catch {
    ctx.addIssue({ code: 'custom', message: DRIVE_DATE_MESSAGE });
    return z.NEVER;
  }
});

const dedupeIgnoringCase = (values) => {
  const seen = new Set();
  return values.filter((value) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const cgpaField = z.number().min(0).max(10).refine(hasAtMostTwoDecimals, TWO_DECIMALS);
const percentField = z.number().min(0).max(100).refine(hasAtMostTwoDecimals, TWO_DECIMALS);

const roleTitleField = z.string().trim().max(100);
const locationField = z.string().trim().max(100);
const packageLpaField = z.number().min(0).max(500).refine(hasAtMostTwoDecimals, TWO_DECIMALS);
const requiredSkillsField = z
  .array(z.string().trim().min(1).max(50))
  .max(MAX_SKILLS, { error: `At most ${MAX_SKILLS} skills` })
  .transform(dedupeIgnoringCase);

const hasAtLeastOneField = (value) => Object.keys(value).length > 0;
const AT_LEAST_ONE = { error: 'Provide at least one field to update' };

// Create drops unknown fields (D4); update rejects them. Nested objects follow the same mode.
function buildShapes(objectOf) {
  const target = objectOf({
    programmeId: objectIdSchema,
    yearOfPassing: z.number().int().min(MIN_YEAR).max(MAX_YEAR),
    minCgpa: cgpaField.optional(),
    minTenth: percentField.optional(),
    minTwelfth: percentField.optional(),
    maxActiveBacklogs: z.number().int().min(0).max(50).optional(),
  });

  const instructions = objectOf({
    dressCode: z.string().trim().max(200).optional(),
    venue: z.string().trim().max(200).optional(),
    notes: z.string().trim().max(2000).optional(),
  });

  return {
    companyId: objectIdSchema,
    sessionId: objectIdSchema,
    level: z.enum(DRIVE_LEVELS),
    ownerDepartmentId: objectIdSchema,
    roleTitle: roleTitleField,
    location: locationField,
    packageLpa: packageLpaField,
    requiredSkills: requiredSkillsField,
    isDream: z.boolean(),
    instructions,
    targets: z.array(target).max(MAX_TARGETS, { error: `At most ${MAX_TARGETS} targets` }),
  };
}

const createShapes = buildShapes(z.object);
const updateShapes = buildShapes(z.strictObject);

const idParamsSchema = z.object({ id: objectIdSchema });

const listDrivesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(DRIVE_STATUSES).optional(),
  level: z.enum(DRIVE_LEVELS).optional(),
  sessionId: objectIdSchema.optional(),
  companyId: objectIdSchema.optional(),
});

// A Draft may have no targets; publishing needs at least one (D84).
const createDriveSchema = z.object({
  companyId: createShapes.companyId,
  sessionId: createShapes.sessionId.optional(),
  level: createShapes.level,
  ownerDepartmentId: createShapes.ownerDepartmentId.optional(),
  roleTitle: createShapes.roleTitle.optional(),
  location: createShapes.location.optional(),
  packageLpa: createShapes.packageLpa.optional(),
  requiredSkills: createShapes.requiredSkills.optional(),
  isDream: createShapes.isDream.optional(),
  dates: z.object({
    registrationOpensAt: dateTimeField,
    registrationClosesAt: dateTimeField.optional(),
    driveDate: driveDateField,
  }),
  instructions: createShapes.instructions.optional(),
  targets: createShapes.targets.default([]),
});

// targets replaces the whole list; dates and instructions may carry any subset of their keys.
const updateDriveSchema = z
  .strictObject({
    companyId: updateShapes.companyId.optional(),
    sessionId: updateShapes.sessionId.optional(),
    level: updateShapes.level.optional(),
    ownerDepartmentId: updateShapes.ownerDepartmentId.optional(),
    roleTitle: updateShapes.roleTitle.optional(),
    location: updateShapes.location.optional(),
    packageLpa: updateShapes.packageLpa.optional(),
    requiredSkills: updateShapes.requiredSkills.optional(),
    isDream: updateShapes.isDream.optional(),
    dates: z
      .strictObject({
        registrationOpensAt: dateTimeField.optional(),
        registrationClosesAt: dateTimeField.optional(),
        driveDate: driveDateField.optional(),
      })
      .refine(hasAtLeastOneField, { error: 'Provide at least one date' })
      .optional(),
    instructions: updateShapes.instructions.refine(hasAtLeastOneField, AT_LEAST_ONE).optional(),
    targets: updateShapes.targets.optional(),
  })
  .refine(hasAtLeastOneField, AT_LEAST_ONE);

const reasonField = z.string().trim().min(5).max(500);

const emptyBodySchema = z.strictObject({});
// D117 / D277: the server picks the target and every status; extra keys are refused.
const applyBodySchema = z.strictObject({});
const reopenDriveSchema = z.strictObject({ reason: reasonField, registrationClosesAt: dateTimeField });
const unlockCriteriaSchema = z.strictObject({ reason: reasonField });

module.exports = {
  idParamsSchema,
  listDrivesQuerySchema,
  createDriveSchema,
  updateDriveSchema,
  emptyBodySchema,
  applyBodySchema,
  reopenDriveSchema,
  unlockCriteriaSchema,
  driveDateField,
  MAX_TARGETS,
};
