const { parseDateToUtc } = require('../src/utils/dates');

const iso = (value) => parseDateToUtc(value).toISOString();

describe('parseDateToUtc()', () => {
  it('converts an explicit IST offset to UTC', () => {
    expect(iso('2026-11-10T09:00:00+05:30')).toBe('2026-11-10T03:30:00.000Z');
  });

  it('treats a date-time without an offset as IST', () => {
    expect(iso('2026-11-10T09:00:00')).toBe('2026-11-10T03:30:00.000Z');
  });

  it('keeps a UTC (Z) value as it is', () => {
    expect(iso('2026-11-10T09:00:00Z')).toBe('2026-11-10T09:00:00.000Z');
  });

  it('treats a date-only value as midnight IST', () => {
    expect(iso('2026-11-10')).toBe('2026-11-09T18:30:00.000Z');
  });

  it('accepts other offsets, minutes-only times and milliseconds', () => {
    expect(iso('2026-11-10T09:00-04:00')).toBe('2026-11-10T13:00:00.000Z');
    expect(iso('2026-11-10T09:00:00.5Z')).toBe('2026-11-10T09:00:00.500Z');
  });

  it('returns a Date', () => {
    expect(parseDateToUtc('2026-11-10')).toBeInstanceOf(Date);
  });

  it.each(['banana', '', '2026-13-01', '2026-02-30', '2026-11-10T24:00:00', '10/11/2026', '2026-11-10T09:00:00+25:00'])(
    'throws for "%s"',
    (value) => {
      expect(() => parseDateToUtc(value)).toThrow();
    }
  );

  it.each([null, undefined, 1731200000000, new Date()])('throws for a non-string (%p)', (value) => {
    expect(() => parseDateToUtc(value)).toThrow(TypeError);
  });
});
