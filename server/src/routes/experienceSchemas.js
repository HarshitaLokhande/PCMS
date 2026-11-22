const { z } = require('zod');
const { MODERATION_STATUSES } = require('../models/enums');
const { cleanLine, cleanText, looksLikeMarkup } = require('../utils/plainText');

const PLAIN_TEXT_ONLY = 'Use plain text only';
const maxYear = () => new Date().getFullYear() + 1;

const plainLine = (min, max) =>
  z
    .string()
    .transform((value) => cleanLine(value))
    .refine((value) => !looksLikeMarkup(value), { error: PLAIN_TEXT_ONLY })
    .refine((value) => value.length >= min && value.length <= max, {
      error: `Must be between ${min} and ${max} characters`,
    });

const plainTips = z
  .string()
  .transform((value) => cleanText(value))
  .refine((value) => !looksLikeMarkup(value), { error: PLAIN_TEXT_ONLY })
  .refine((value) => value.length <= 2000, { error: 'Must be at most 2000 characters' });

const submitExperienceSchema = z.strictObject({
  company: plainLine(1, 100),
  role: plainLine(1, 100),
  year: z.number().int().min(2000).max(maxYear()),
  rounds: z.array(plainLine(1, 100)).max(10).default([]),
  topics: z.array(plainLine(1, 50)).max(20).default([]),
  tips: plainTips.optional(),
  anonymous: z.boolean().optional().default(true),
});

const listApprovedQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  company: z.string().max(100).optional(),
  year: z.coerce.number().int().min(2000).max(9999).optional(),
});

const listModerationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(MODERATION_STATUSES).optional().default('Pending'),
});

const idParamsSchema = z.object({
  id: z.string().min(1),
});

const moderateBodySchema = z
  .strictObject({
    action: z.enum(['approve', 'reject', 'anonymize']),
    reason: z.string().trim().min(5).max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.action === 'reject' && (value.reason == null || value.reason === '')) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'A reason of 5 to 500 characters is required when rejecting',
      });
    }
  });

module.exports = {
  submitExperienceSchema,
  listApprovedQuerySchema,
  listModerationQuerySchema,
  idParamsSchema,
  moderateBodySchema,
};
