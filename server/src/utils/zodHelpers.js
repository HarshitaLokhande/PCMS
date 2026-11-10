const { z } = require('zod');
const { parseDateTimeToUtc } = require('./dates');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// z.coerce.boolean() would turn the string "false" into true, so map the two strings explicitly.
const activeQueryField = z.enum(['true', 'false']).transform((value) => value === 'true');

const DATE_TIME_MESSAGE = 'Enter a date and time, for example 2026-11-20T17:00:00+05:30';

// A full date and time; no offset means IST; the result is a UTC Date (DRV-12, D80).
const dateTimeField = z.string({ error: DATE_TIME_MESSAGE }).transform((value, ctx) => {
  try {
    return parseDateTimeToUtc(value);
  } catch {
    ctx.addIssue({ code: 'custom', message: DATE_TIME_MESSAGE });
    return z.NEVER;
  }
});

module.exports = { objectIdSchema, paginationQuerySchema, activeQueryField, dateTimeField, DATE_TIME_MESSAGE };
