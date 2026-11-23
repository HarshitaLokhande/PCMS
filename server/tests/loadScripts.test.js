const { isSafeDatabaseName, databaseNameFromUri } = require('../scripts/lib/dbSafety');
const { percentile } = require('../scripts/lib/loadStats');
const { isAllowedLoadTestHost } = require('../scripts/lib/loadHost');

describe('database-name safety (D286)', () => {
  test('accepts pcms_dev and pcms_loadtest', () => {
    expect(isSafeDatabaseName('pcms_dev')).toBe(true);
    expect(isSafeDatabaseName('pcms_loadtest')).toBe(true);
  });

  test('refuses prod names, empty names and names that do not end with the safe suffixes', () => {
    expect(isSafeDatabaseName('pcms_prod')).toBe(false);
    expect(isSafeDatabaseName('prod')).toBe(false);
    expect(isSafeDatabaseName('mydb')).toBe(false);
    expect(isSafeDatabaseName('pcms_dev_prod')).toBe(false);
    expect(isSafeDatabaseName('')).toBe(false);
    expect(isSafeDatabaseName('PCMS_PROD_copy')).toBe(false);
    expect(isSafeDatabaseName(null)).toBe(false);
    expect(isSafeDatabaseName(undefined)).toBe(false);
  });

  test('databaseNameFromUri reads the path segment and never needs a live connection', () => {
    expect(databaseNameFromUri('mongodb://127.0.0.1:27017/pcms_dev')).toBe('pcms_dev');
    expect(databaseNameFromUri('mongodb+srv://u:p@host/pcms_loadtest?retryWrites=true')).toBe('pcms_loadtest');
    expect(databaseNameFromUri('')).toBe('');
  });
});

describe('percentile (D286)', () => {
  test('computes known percentiles on a fixed array', () => {
    const values = [10, 20, 30, 40, 50];
    expect(percentile(values, 0)).toBe(10);
    expect(percentile(values, 50)).toBe(30);
    expect(percentile(values, 100)).toBe(50);
    expect(percentile([100, 200, 300, 400], 50)).toBe(250);
    expect(percentile([], 95)).toBe(0);
  });
});

describe('load test host check (D286)', () => {
  test('allows localhost and 127.0.0.1 only unless allow-remote', () => {
    expect(isAllowedLoadTestHost('http://localhost:5000')).toBe(true);
    expect(isAllowedLoadTestHost('http://127.0.0.1:5000')).toBe(true);
    expect(isAllowedLoadTestHost('https://example.com')).toBe(false);
    expect(isAllowedLoadTestHost('https://example.com', true)).toBe(true);
    expect(isAllowedLoadTestHost('not-a-url')).toBe(false);
  });
});
