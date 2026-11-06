const { badRequest } = require('../utils/AppError');
const { formatZodIssues } = require('../utils/zodIssues');

const PARTS = ['body', 'query', 'params'];

function validate(schemas = {}) {
  return (req, res, next) => {
    const validated = {};
    const details = [];

    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) {
        validated[part] = {};
        continue;
      }
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        validated[part] = result.data;
      } else {
        details.push(...formatZodIssues(result.error.issues, part));
      }
    }

    if (details.length > 0) {
      throw badRequest('Validation failed', details);
    }

    req.validated = validated;
    next();
  };
}

module.exports = validate;
