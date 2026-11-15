const { z } = require('zod');
const { APPLICATION_STATUSES } = require('../models/enums');
const { objectIdSchema, paginationQuerySchema, activeQueryField } = require('../utils/zodHelpers');

const REVIEW_QUERY_VALUES = Object.freeze({
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  notRequired: 'NotRequired',
});

const idParamsSchema = z.object({ id: objectIdSchema });

// D121: the note is optional; status and everything else come from the server.
const withdrawBodySchema = z.strictObject({
  note: z.string().trim().max(500).optional(),
});

// D122: a reason of 5 to 500 characters is always recorded.
const reviewBodySchema = z.strictObject({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(5).max(500),
});

const reviewsQuerySchema = paginationQuerySchema;

const applicantsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(APPLICATION_STATUSES).optional(),
  review: z
    .enum(Object.keys(REVIEW_QUERY_VALUES))
    .transform((value) => REVIEW_QUERY_VALUES[value])
    .optional(),
  verified: activeQueryField.optional(),
});

// D135: Shortlisted, InRound and Rejected only; note 5 to 500 when present.
const changeStatusBodySchema = z.strictObject({
  status: z.enum(['Shortlisted', 'InRound', 'Rejected']),
  note: z.string().trim().min(5).max(500).optional(),
});

// D148, D170: at least one of attendance and result; name trimmed 1 to 100.
const roundBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    attendance: z.enum(['Present', 'Absent']).optional(),
    result: z.enum(['Pending', 'Cleared', 'Rejected']).optional(),
    note: z.string().trim().min(5).max(500).optional(),
  })
  .refine((value) => value.attendance !== undefined || value.result !== undefined, {
    error: 'Provide attendance or result',
  });

module.exports = {
  idParamsSchema,
  withdrawBodySchema,
  reviewBodySchema,
  reviewsQuerySchema,
  applicantsQuerySchema,
  changeStatusBodySchema,
  roundBodySchema,
};
