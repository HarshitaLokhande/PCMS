const { badRequest } = require('../utils/AppError');
const { formatZodIssues } = require('../utils/zodIssues');

const PARTS = ['body', 'query', 'params'];

// NFR-2 / D277: reject Mongo operators in query objects (role[$ne]=x → { role: { $ne: 'x' } }).
function rejectQueryOperators(query) {
  for (const [key, value] of Object.entries(query || {})) {
    if (key.includes('$')) {
      return [{ path: `query.${key}`, message: 'Invalid query' }];
    }
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      return [{ path: `query.${key}`, message: 'Invalid query' }];
    }
  }
  return null;
}

function validate(schemas = {}) {
  return (req, res, next) => {
    const validated = {};
    const details = [];

    if (schemas.query) {
      const operatorDetails = rejectQueryOperators(req.query);
      if (operatorDetails) {
        throw badRequest('Validation failed', operatorDetails);
      }
    }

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
