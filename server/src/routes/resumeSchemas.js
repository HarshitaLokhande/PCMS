const { z } = require('zod');
const { objectIdSchema } = require('../utils/zodHelpers');

const confirmSkillsSchema = z.strictObject({
  skills: z.array(z.string().max(50)).max(50),
});

const matchQuerySchema = z.strictObject({
  driveId: objectIdSchema,
});

module.exports = { confirmSkillsSchema, matchQuerySchema };
