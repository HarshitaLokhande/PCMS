const { z } = require('zod');
const { ASSIGNMENT_FUNCTIONS } = require('../models/enums');
const { objectIdSchema, paginationQuerySchema, activeQueryField } = require('../utils/zodHelpers');

const idParamsSchema = z.object({ id: objectIdSchema });

const scopeSchema = z.strictObject({
  departmentId: objectIdSchema.optional(),
  categoryId: objectIdSchema.optional(),
  programmeIds: z.array(objectIdSchema).max(50).optional(),
});

const functionsField = z
  .array(z.enum(ASSIGNMENT_FUNCTIONS))
  .min(1)
  .max(6)
  .refine((values) => new Set(values).size === values.length, {
    error: 'functions must be distinct',
  });

// Never accept assignedBy, role or active on create (AGENTS rule 10).
const createAssignmentSchema = z.strictObject({
  userId: objectIdSchema,
  driveId: objectIdSchema,
  functions: functionsField,
  scope: scopeSchema.optional(),
});

const updateAssignmentSchema = z
  .strictObject({
    functions: functionsField.optional(),
    scope: scopeSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field to update' });

const listAssignmentsQuerySchema = paginationQuerySchema.extend({
  driveId: objectIdSchema.optional(),
  userId: objectIdSchema.optional(),
  active: activeQueryField.optional(),
});

// driveId is a plain string so a malformed id reaches the service (admin 404 / staff 403, D27).
const listCandidatesQuerySchema = z.strictObject({
  driveId: z.string().min(1),
  q: z.string().trim().min(2).max(50).optional(),
});

module.exports = {
  idParamsSchema,
  createAssignmentSchema,
  updateAssignmentSchema,
  listAssignmentsQuerySchema,
  listCandidatesQuerySchema,
};
