const { z } = require('zod');
const { DEBARMENT_STATUSES } = require('../models/enums');
const { objectIdSchema, paginationQuerySchema } = require('../utils/zodHelpers');

const idParamsSchema = z.object({ id: objectIdSchema });

const listDebarmentsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(DEBARMENT_STATUSES).optional(),
});

// D164: confirm may send drivesRemaining; waive must not.
const decisionBodySchema = z
  .strictObject({
    decision: z.enum(['confirm', 'waive']),
    drivesRemaining: z.number().int().min(1).max(20).optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .superRefine((value, ctx) => {
    if (value.decision === 'waive' && value.drivesRemaining !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['drivesRemaining'],
        message: 'drivesRemaining is only allowed when confirming',
      });
    }
  });

module.exports = { idParamsSchema, listDebarmentsQuerySchema, decisionBodySchema };
