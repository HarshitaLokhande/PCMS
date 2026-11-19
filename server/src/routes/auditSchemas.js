const { z } = require('zod');
const { objectIdSchema } = require('../utils/zodHelpers');
const { parseRangeBoundaryToUtc } = require('../utils/dates');

const DATE_MESSAGE = 'Enter a date such as 2026-11-20 or 2026-11-20T17:00:00+05:30';

// The text is checked here; the service turns it into a UTC boundary (D235).
const dateField = z.string().refine((value) => {
  try {
    parseRangeBoundaryToUtc(value, 'start');
    return true;
  } catch {
    return false;
  }
}, DATE_MESSAGE);

const auditQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  action: z
    .string()
    .max(60)
    .regex(/^[A-Za-z0-9_]+$/, 'Use letters, digits and underscores only')
    .optional(),
  entityType: z
    .string()
    .max(40)
    .regex(/^[A-Za-z0-9_]+$/, 'Use letters, digits and underscores only')
    .optional(),
  entityId: objectIdSchema.optional(),
  driveId: objectIdSchema.optional(),
  actorId: objectIdSchema.optional(),
  from: dateField.optional(),
  to: dateField.optional(),
});

module.exports = { auditQuerySchema };
