const { cleanLine, cleanText, looksLikeMarkup } = require('../src/utils/plainText');

describe('cleanLine()', () => {
  it('removes control characters, trims and collapses runs of spaces and tabs', () => {
    expect(cleanLine('  hello\t\tworld  ')).toBe('hello world');
    expect(cleanLine('a\u0000b\u0007c')).toBe('abc');
    expect(cleanLine('one   two\t three')).toBe('one two three');
  });

  it('returns an empty string for blank input', () => {
    expect(cleanLine('   \t  ')).toBe('');
    expect(cleanLine('')).toBe('');
  });
});

describe('cleanText()', () => {
  it('removes control characters except line breaks and normalizes breaks', () => {
    expect(cleanText('line1\r\nline2\rline3')).toBe('line1\nline2\nline3');
    expect(cleanText('a\u0000b\nc')).toBe('ab\nc');
  });

  it('trims and keeps at most two consecutive blank lines', () => {
    expect(cleanText('  hello  \n\n\n\nworld  ')).toBe('hello  \n\nworld');
    expect(cleanText('\n\n\nonly\n\n\n')).toBe('only');
  });
});

describe('looksLikeMarkup()', () => {
  it('refuses tag-like text such as C++ and <vector>', () => {
    expect(looksLikeMarkup('C++ and <vector>')).toBe(true);
    expect(looksLikeMarkup('see </div> here')).toBe(true);
    expect(looksLikeMarkup('<!-- comment')).toBe(true);
  });

  it('allows comparison text such as a < b', () => {
    expect(looksLikeMarkup('a < b')).toBe(false);
    expect(looksLikeMarkup('score < 10')).toBe(false);
    expect(looksLikeMarkup('plain tips only')).toBe(false);
  });
});
