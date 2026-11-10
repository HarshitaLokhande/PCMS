const { z } = require('zod');
const { objectIdSchema, paginationQuerySchema } = require('../utils/zodHelpers');
const { emailField } = require('./authSchemas');

const MAX_CONTACTS = 10;

// Inner runs of spaces are collapsed so "Tata   Consultancy" and "Tata Consultancy" are the same name (D79).
const nameField = z
  .string()
  .trim()
  .overwrite((value) => value.replace(/\s+/g, ' '))
  .min(2)
  .max(120);

const detailsField = z.string().trim().max(2000);

const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: emailField.optional(),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9 +\-()]{5,20}$/, { error: 'Phone must be 5 to 20 digits, spaces or + - ( )' })
    .optional(),
});

const contactsField = z.array(contactSchema).max(MAX_CONTACTS, { error: `At most ${MAX_CONTACTS} contacts` });

const idParamsSchema = z.object({ id: objectIdSchema });

const listCompaniesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
});

const createCompanySchema = z.object({
  name: nameField,
  details: detailsField.optional(),
  contacts: contactsField.optional(),
});

// Strict so that unknown fields are rejected instead of silently ignored.
const updateCompanySchema = z
  .strictObject({
    name: nameField.optional(),
    details: detailsField.optional(),
    contacts: contactsField.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field to update' });

module.exports = { idParamsSchema, listCompaniesQuerySchema, createCompanySchema, updateCompanySchema };
