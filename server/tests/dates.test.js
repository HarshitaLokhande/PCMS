const { parseDateToUtc, parseDateTimeToUtc } = require('../src/utils/dates');
const { dateTimeField, DATE_TIME_MESSAGE } = require('../src/utils/zodHelpers');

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

describe('parseDateTimeToUtc()', () => {
  const isoDateTime = (value) => parseDateTimeToUtc(value).toISOString();

  it('rejects a date-only value that parseDateToUtc still accepts', () => {
    expect(() => parseDateTimeToUtc('2026-11-20')).toThrow(RangeError);
    expect(iso('2026-11-20')).toBe('2026-11-19T18:30:00.000Z');
  });

  it('converts an explicit IST offset to UTC', () => {
    expect(isoDateTime('2026-11-20T17:00:00+05:30')).toBe('2026-11-20T11:30:00.000Z');
  });

  it('treats a value without an offset as IST', () => {
    expect(isoDateTime('2026-11-20T17:00:00')).toBe('2026-11-20T11:30:00.000Z');
  });

  it('keeps a UTC (Z) value as it is', () => {
    expect(isoDateTime('2026-11-20T17:00:00Z')).toBe('2026-11-20T17:00:00.000Z');
  });

  it('accepts the last second of the day', () => {
    expect(isoDateTime('2026-11-20T23:59:59')).toBe('2026-11-20T18:29:59.000Z');
    expect(isoDateTime('2026-11-20T23:59:59+05:30')).toBe('2026-11-20T18:29:59.000Z');
  });

  it.each(['2026-02-30T10:00:00', '2026-13-01T10:00:00', '2026-11-31T10:00:00', '2026-11-20T24:00:00', '2026-11-20T10:60:00'])(
    'rejects the impossible value "%s"',
    (value) => {
      expect(() => parseDateTimeToUtc(value)).toThrow(RangeError);
    }
  );

  it.each(['banana', '', '20/11/2026 17:00'])('rejects "%s"', (value) => {
    expect(() => parseDateTimeToUtc(value)).toThrow();
  });

  it.each([null, undefined, 1731200000000, new Date()])('throws for a non-string (%p)', (value) => {
    expect(() => parseDateTimeToUtc(value)).toThrow(TypeError);
  });
});

describe('IST deadline against the current UTC time (Day 4 item 4)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  const deadline = () => parseDateTimeToUtc('2026-11-20T17:00:00+05:30');
  const isReached = (closesAt) => closesAt.getTime() <= Date.now();

  it('is still ahead one millisecond before 11:30:00Z', () => {
    jest.useFakeTimers({ now: new Date('2026-11-20T11:29:59.999Z') });
    expect(isReached(deadline())).toBe(false);
  });

  it('is reached exactly at 11:30:00.000Z', () => {
    jest.useFakeTimers({ now: new Date('2026-11-20T11:30:00.000Z') });
    expect(isReached(deadline())).toBe(true);
  });
});

describe('dateTimeField', () => {
  it('returns a UTC Date for an IST value', () => {
    expect(dateTimeField.parse('2026-11-20T17:00:00').toISOString()).toBe('2026-11-20T11:30:00.000Z');
  });

  it.each(['2026-11-20', '2026-02-30T10:00:00', 'soon', 1731200000000, null])(
    'rejects %p with the date-time message',
    (value) => {
      const result = dateTimeField.safeParse(value);
      expect(result.success).toBe(false);
      expect(result.error.issues.map((issue) => issue.message)).toEqual([DATE_TIME_MESSAGE]);
    }
  );
});
