const mongoose = require('mongoose');
const { objectIdSchema, paginationQuerySchema } = require('../src/utils/zodHelpers');

describe('objectIdSchema', () => {
  it('accepts a 24-hex ObjectId string', () => {
    const id = String(new mongoose.Types.ObjectId());
    expect(objectIdSchema.parse(id)).toBe(id);
  });

  it.each([
    ['too short', 'abc123'],
    ['non-hex characters', 'zzzzzzzzzzzzzzzzzzzzzzzz'],
    ['12-character string', 'aaaaaaaaaaaa'],
    ['operator object', { $gt: '' }],
  ])('rejects a %s', (_label, value) => {
    expect(objectIdSchema.safeParse(value).success).toBe(false);
  });
});

describe('paginationQuerySchema', () => {
  it('defaults page to 1 and limit to 20', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  it('coerces string values', () => {
    expect(paginationQuerySchema.parse({ page: '3', limit: '50' })).toEqual({ page: 3, limit: 50 });
  });

  it.each([
    ['page 0', { page: '0' }],
    ['limit 0', { limit: '0' }],
    ['limit over 100', { limit: '101' }],
    ['a non-number page', { page: 'abc' }],
  ])('rejects %s', (_label, query) => {
    expect(paginationQuerySchema.safeParse(query).success).toBe(false);
  });
});
