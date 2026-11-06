const { z } = require('zod');
const { objectIdSchema } = require('../utils/zodHelpers');
const { parseDateToUtc } = require('../utils/dates');

const MIN_BATCH = 2000;
const MAX_BATCH = 2100;

const nameField = z.string().trim().min(2).max(100);
const guidelinesVersionField = z.string().trim().min(1).max(50);

const eligibleBatchesField = z
  .array(z.number().int().min(MIN_BATCH).max(MAX_BATCH))
  .min(1)
  .transform((years) => [...new Set(years)]);

// Values without an offset are read as IST and stored as UTC (DRV-12).
const dateField = z.string().transform((value, ctx) => {
  try {
    return parseDateToUtc(value);
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Must be an ISO 8601 date, for example 2026-11-10T09:00:00+05:30' });
    return z.NEVER;
  }
});

const endAfterStart = (value) =>
  !(value.startDate instanceof Date) ||
  !(value.endDate instanceof Date) ||
  value.endDate.getTime() > value.startDate.getTime();
const END_AFTER_START = { error: 'endDate must be after startDate', path: ['endDate'] };

const hasAtLeastOneField = (value) => Object.keys(value).length > 0;
const AT_LEAST_ONE = { error: 'Provide at least one field to update' };

const idParamsSchema = z.object({ id: objectIdSchema });

const createSessionSchema = z
  .object({
    name: nameField,
    eligibleBatches: eligibleBatchesField,
    startDate: dateField,
    endDate: dateField,
    guidelinesVersion: guidelinesVersionField.optional(),
  })
  .refine(endAfterStart, END_AFTER_START);

// Strict so that fields which cannot be edited are rejected instead of silently ignored.
const updateSessionSchema = z
  .strictObject({
    name: nameField.optional(),
    eligibleBatches: eligibleBatchesField.optional(),
    startDate: dateField.optional(),
    endDate: dateField.optional(),
    guidelinesVersion: guidelinesVersionField.optional(),
    active: z.boolean().optional(),
  })
  .refine(hasAtLeastOneField, AT_LEAST_ONE)
  .refine(endAfterStart, END_AFTER_START);

module.exports = { idParamsSchema, createSessionSchema, updateSessionSchema };
