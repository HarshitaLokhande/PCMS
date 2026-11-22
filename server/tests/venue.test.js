const { validateVenue } = require('../src/utils/venue');

describe('validateVenue()', () => {
  it('accepts a plain place name and http(s) links', () => {
    expect(validateVenue('Seminar Hall 2')).toBe('Seminar Hall 2');
    expect(validateVenue('https://meet.example.com/x')).toBe('https://meet.example.com/x');
    expect(validateVenue('http://x.org')).toBe('http://x.org');
  });

  it('trims and cleans spaces', () => {
    expect(validateVenue('  Seminar   Hall  2  ')).toBe('Seminar Hall 2');
    expect(validateVenue('\tRoom\tA\t')).toBe('Room A');
  });

  it('refuses non-http schemes, markup, empty and overlong values', () => {
    expect(() => validateVenue('javascript:alert(1)')).toThrow();
    expect(() => validateVenue('data:text/html,x')).toThrow();
    expect(() => validateVenue('ftp://x')).toThrow();
    expect(() => validateVenue('Hall <b>1</b>')).toThrow();
    expect(() => validateVenue('')).toThrow();
    expect(() => validateVenue('   ')).toThrow();
    expect(() => validateVenue('x'.repeat(201))).toThrow();
  });
});
