const { z } = require('zod');
const { objectIdSchema, paginationQuerySchema, activeQueryField } = require('../utils/zodHelpers');

const idParamsSchema = z.object({ id: objectIdSchema });

const listNotificationsQuerySchema = paginationQuerySchema.extend({
  unread: activeQueryField.optional(),
});

const emptyBodySchema = z.strictObject({});

module.exports = { idParamsSchema, listNotificationsQuerySchema, emptyBodySchema };
