const { z } = require('zod');
const { DRIVE_STATUSES } = require('../models/enums');
const { objectIdSchema } = require('../utils/zodHelpers');

const overviewQuerySchema = z.strictObject({
  sessionId: objectIdSchema.optional(),
  batch: z.coerce.number().int().min(2000).max(2100).optional(),
  departmentId: objectIdSchema.optional(),
});

const driveListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(DRIVE_STATUSES).optional(),
  sessionId: objectIdSchema.optional(),
});

// Plain string so a malformed id reaches the service (admin 404 / staff 403).
const driveIdParamsSchema = z.strictObject({
  id: z.string().min(1),
});

const emptyQuerySchema = z.strictObject({});

module.exports = {
  overviewQuerySchema,
  driveListQuerySchema,
  driveIdParamsSchema,
  emptyQuerySchema,
};
