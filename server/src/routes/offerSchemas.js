const { z } = require('zod');
const { objectIdSchema } = require('../utils/zodHelpers');
const { parseDateToUtc } = require('../utils/dates');

const idParamsSchema = z.object({ id: objectIdSchema });

const OFFER_DATE_MESSAGE = 'Enter a date, for example 2026-11-25 or 2026-11-25T09:30:00+05:30';

// Date-only means midnight IST; a value with an offset is respected; stored in UTC (rule 15).
const offerDateField = z.string({ error: OFFER_DATE_MESSAGE }).transform((value, ctx) => {
  try {
    return parseDateToUtc(value);
  } catch {
    ctx.addIssue({ code: 'custom', message: OFFER_DATE_MESSAGE });
    return z.NEVER;
  }
});

const TWO_DECIMALS_PATTERN = /^\d+(\.\d{1,2})?$/;
const packageLpaField = z
  .number()
  .min(0)
  .max(500)
  .refine((value) => TWO_DECIMALS_PATTERN.test(String(value)), { error: 'At most 2 decimal places' });

// D139: type required; role and packageLpa optional (default from the drive); dates only for internship (checked in the service).
const selectBodySchema = z.strictObject({
  type: z.enum(['fulltime', 'internship', 'ppo']),
  role: z.string().trim().min(1).max(100).optional(),
  packageLpa: packageLpaField.optional(),
  startDate: offerDateField.optional(),
  endDate: offerDateField.optional(),
  note: z.string().trim().min(5).max(500).optional(),
});

// D140: staff status route; joiningDate / reason validated further in the service.
const changeStatusBodySchema = z.strictObject({
  status: z.enum(['OfferLetterReceived', 'Accepted', 'Declined', 'CancelledByCompany']),
  joiningDate: offerDateField.optional(),
  reason: z.string().trim().min(5).max(500).optional(),
  note: z.string().trim().min(5).max(500).optional(),
});

const acceptBodySchema = z.strictObject({
  note: z.string().trim().min(5).max(500).optional(),
});

const declineBodySchema = z.strictObject({
  reason: z.string().trim().min(5).max(500),
});

const chooseBodySchema = z.strictObject({
  offerId: objectIdSchema,
});

// D161: override reason required, 5 to 500 characters.
const overrideBodySchema = z.strictObject({
  reason: z.string().trim().min(5).max(500),
});

module.exports = {
  idParamsSchema,
  selectBodySchema,
  changeStatusBodySchema,
  acceptBodySchema,
  declineBodySchema,
  chooseBodySchema,
  overrideBodySchema,
};
