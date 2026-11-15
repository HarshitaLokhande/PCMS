const { IST_OFFSET_MS, formatIst } = require('../src/utils/formatIst');

describe('formatIst', () => {
  it('adds 5 hours 30 minutes by arithmetic', () => {
    expect(IST_OFFSET_MS).toBe((5 * 60 + 30) * 60 * 1000);
    // 2026-11-15T00:00:00.000Z → 05:30 IST on the same calendar day
    expect(formatIst(new Date('2026-11-15T00:00:00.000Z'))).toBe('15/11/2026, 05:30 IST');
    // Crosses the IST date boundary
    expect(formatIst(new Date('2026-11-14T20:00:00.000Z'))).toBe('15/11/2026, 01:30 IST');
  });
});
