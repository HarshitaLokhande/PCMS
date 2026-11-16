const { z } = require('zod');
const { INTERVIEW_MODES, QUEUE_STATUSES } = require('../models/enums');
const { objectIdSchema, dateTimeField } = require('../utils/zodHelpers');

const idParamsSchema = z.object({ id: objectIdSchema });

const hasAtLeastOneField = (value) => Object.keys(value).length > 0;
const AT_LEAST_ONE = { error: 'Provide at least one field to update' };

const createRoundSchema = z.strictObject({
  driveId: objectIdSchema,
  name: z.string().trim().min(1).max(100),
  mode: z.enum(INTERVIEW_MODES),
  dateTime: dateTimeField,
  location: z.string().trim().max(200).optional(),
});

const updateRoundSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    mode: z.enum(INTERVIEW_MODES).optional(),
    dateTime: dateTimeField.optional(),
    location: z.string().trim().max(200).optional(),
  })
  .refine(hasAtLeastOneField, AT_LEAST_ONE);

const listRoundsQuerySchema = z.strictObject({
  driveId: objectIdSchema,
});

const volunteerIdsField = z
  .array(objectIdSchema)
  .max(20)
  .refine((values) => new Set(values).size === values.length, {
    error: 'volunteerIds must be distinct',
  });

const createPanelSchema = z.strictObject({
  roundId: objectIdSchema,
  name: z.string().trim().min(1).max(100),
  room: z.string().trim().min(1).max(100),
  volunteerIds: volunteerIdsField.optional(),
});

const updatePanelSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    room: z.string().trim().min(1).max(100).optional(),
    volunteerIds: volunteerIdsField.optional(),
  })
  .refine(hasAtLeastOneField, AT_LEAST_ONE);

const listPanelsQuerySchema = z
  .strictObject({
    roundId: objectIdSchema.optional(),
    driveId: objectIdSchema.optional(),
  })
  .refine((value) => Boolean(value.roundId) !== Boolean(value.driveId), {
    error: 'Provide exactly one of roundId or driveId',
  });

const driveIdParamsSchema = z.object({ driveId: objectIdSchema });

const addEntriesBodySchema = z.strictObject({
  studentIds: z
    .array(objectIdSchema)
    .min(1)
    .max(100)
    .refine((values) => new Set(values).size === values.length, {
      error: 'studentIds must be distinct',
    }),
});

const removeEntryBodySchema = z.strictObject({
  reason: z.string().trim().min(5).max(500),
});

const updateStatusBodySchema = z.strictObject({
  status: z.enum(QUEUE_STATUSES),
  note: z.string().trim().min(5).max(500).optional(),
});

module.exports = {
  idParamsSchema,
  createRoundSchema,
  updateRoundSchema,
  listRoundsQuerySchema,
  createPanelSchema,
  updatePanelSchema,
  listPanelsQuerySchema,
  driveIdParamsSchema,
  addEntriesBodySchema,
  removeEntryBodySchema,
  updateStatusBodySchema,
};
