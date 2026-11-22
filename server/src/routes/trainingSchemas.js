const { z } = require('zod');
const { objectIdSchema, dateTimeField } = require('../utils/zodHelpers');
const { validateVenue } = require('../utils/venue');

const hasAtLeastOneField = (value) => Object.keys(value).length > 0;
const AT_LEAST_ONE = { error: 'Provide at least one field to update' };

const titleField = z.string().trim().min(1).max(120);

const venueField = z.string().transform((value, ctx) => {
  try {
    return validateVenue(value);
  } catch (err) {
    ctx.addIssue({ code: 'custom', message: err.message || 'Invalid venue' });
    return z.NEVER;
  }
});

const capacityField = z.number().int().min(1).max(1000);

const scheduleField = z
  .strictObject({
    start: dateTimeField,
    end: dateTimeField,
  })
  .refine((value) => value.end.getTime() > value.start.getTime(), {
    error: 'schedule.end must be after schedule.start',
    path: ['end'],
  });

// Malformed ids reach the service for a 404 (same pattern as experience moderation).
const idParamsSchema = z.object({
  id: z.string().min(1),
});

const createSessionSchema = z.strictObject({
  title: titleField,
  schedule: scheduleField,
  venue: venueField,
  capacity: capacityField,
});

const updateSessionSchema = z
  .strictObject({
    title: titleField.optional(),
    schedule: scheduleField.optional(),
    venue: venueField.optional(),
    capacity: capacityField.optional(),
  })
  .refine(hasAtLeastOneField, AT_LEAST_ONE);

const listSessionsQuerySchema = z.strictObject({
  when: z.enum(['upcoming', 'past', 'all']).optional().default('upcoming'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const attendanceBodySchema = z.strictObject({
  attended: z.boolean(),
  userIds: z
    .array(objectIdSchema)
    .min(1)
    .max(100)
    .refine((values) => new Set(values.map((id) => id.toLowerCase())).size === values.length, {
      error: 'userIds must be distinct',
    }),
});

module.exports = {
  idParamsSchema,
  createSessionSchema,
  updateSessionSchema,
  listSessionsQuerySchema,
  attendanceBodySchema,
};
