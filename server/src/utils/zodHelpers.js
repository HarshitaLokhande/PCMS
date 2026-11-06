const { z } = require('zod');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// z.coerce.boolean() would turn the string "false" into true, so map the two strings explicitly.
const activeQueryField = z.enum(['true', 'false']).transform((value) => value === 'true');

module.exports = { objectIdSchema, paginationQuerySchema, activeQueryField };
