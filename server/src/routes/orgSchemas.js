const { z } = require('zod');
const { objectIdSchema } = require('../utils/zodHelpers');

const MAX_SEMESTERS = 20;

const nameField = z.string().trim().min(2).max(100);
const durationField = z.number().int().min(1).max(MAX_SEMESTERS);
const placementStartField = z.number().int().min(0).max(MAX_SEMESTERS);

// z.coerce.boolean() would turn the string "false" into true, so map the two strings explicitly.
const activeQueryField = z.enum(['true', 'false']).transform((value) => value === 'true');

const hasAtLeastOneField = (value) => Object.keys(value).length > 0;
const AT_LEAST_ONE = { error: 'Provide at least one field to update' };

const startWithinDuration = (value) =>
  value.placementStartsAfterSemester === undefined ||
  value.durationSemesters === undefined ||
  value.placementStartsAfterSemester <= value.durationSemesters;
const START_WITHIN_DURATION = {
  error: 'placementStartsAfterSemester cannot be larger than durationSemesters',
  path: ['placementStartsAfterSemester'],
};

const idParamsSchema = z.object({ id: objectIdSchema });

const namedListQuerySchema = z.object({ active: activeQueryField.optional() });

const createNamedSchema = z.object({ name: nameField });

// Strict so that fields which cannot be edited are rejected instead of silently ignored.
const updateNamedSchema = z
  .strictObject({ name: nameField.optional(), active: z.boolean().optional() })
  .refine(hasAtLeastOneField, AT_LEAST_ONE);

const programmeListQuerySchema = z.object({
  departmentId: objectIdSchema.optional(),
  categoryId: objectIdSchema.optional(),
  active: activeQueryField.optional(),
});

const createProgrammeSchema = z
  .object({
    name: nameField,
    departmentId: objectIdSchema,
    categoryId: objectIdSchema,
    durationSemesters: durationField,
    placementStartsAfterSemester: placementStartField.optional(),
  })
  .refine(startWithinDuration, START_WITHIN_DURATION);

// departmentId and categoryId are not accepted here, so a programme never moves department (D29).
const updateProgrammeSchema = z
  .strictObject({
    name: nameField.optional(),
    active: z.boolean().optional(),
    durationSemesters: durationField.optional(),
    placementStartsAfterSemester: placementStartField.optional(),
  })
  .refine(hasAtLeastOneField, AT_LEAST_ONE)
  .refine(startWithinDuration, START_WITHIN_DURATION);

module.exports = {
  idParamsSchema,
  namedListQuerySchema,
  createNamedSchema,
  updateNamedSchema,
  programmeListQuerySchema,
  createProgrammeSchema,
  updateProgrammeSchema,
};
