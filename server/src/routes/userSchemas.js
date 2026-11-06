const { z } = require('zod');
const { ROLES } = require('../models/enums');
const { objectIdSchema, paginationQuerySchema, activeQueryField } = require('../utils/zodHelpers');
const { emailField } = require('./authSchemas');

const nameField = z.string().trim().min(2).max(100);

const idParamsSchema = z.object({ id: objectIdSchema });

// Any known role passes validation; which roles the caller may create is a permission check (403) in the service.
const createUserSchema = z.object({
  name: nameField,
  email: emailField,
  role: z.enum(ROLES),
  departmentId: objectIdSchema.optional(),
  categoryId: objectIdSchema.optional(),
});

const listUsersQuerySchema = paginationQuerySchema.extend({
  role: z.enum(ROLES).optional(),
  active: activeQueryField.optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

// Strict so role, email or password cannot be smuggled in. null clears a department or category.
const updateUserSchema = z
  .strictObject({
    name: nameField.optional(),
    active: z.boolean().optional(),
    departmentId: objectIdSchema.nullable().optional(),
    categoryId: objectIdSchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field to update' });

module.exports = { idParamsSchema, createUserSchema, listUsersQuerySchema, updateUserSchema };
