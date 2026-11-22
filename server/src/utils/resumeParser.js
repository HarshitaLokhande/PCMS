// In-memory PDF text extraction for resumes (RES-1, D253). Never logs the buffer or text.

const { PDFParse } = require('pdf-parse');

const PDF_MAGIC = Buffer.from('%PDF-');
const MAX_PAGES = 10;
const MAX_CHARS = 20000;
const PARSE_TIMEOUT_MS = 10000;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
// pdf-parse v2 appends markers like "-- 1 of 1 --"; those alone are not resume text.
const PAGE_MARKERS = /\n*--\s+\d+\s+of\s+\d+\s+--\n*/g;

function parseError(code, message) {
  const err = new Error(message);
  err.name = code;
  return err;
}

function collapseControls(text) {
  return String(text ?? '')
    .replace(CONTROL_CHARS, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(PAGE_MARKERS, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function assertPdfMagic(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < PDF_MAGIC.length) {
    throw parseError('NOT_PDF', 'Not a PDF');
  }
  if (!buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
    throw parseError('NOT_PDF', 'Not a PDF');
  }
}

async function parseWithTimeout(buffer) {
  const parser = new PDFParse({ data: buffer });
  let timer;
  const parsePromise = parser.getText({ first: MAX_PAGES });
  // Prevent an unhandled rejection if the parse loses the race to the timeout.
  parsePromise.catch(() => {});
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(parseError('TIMEOUT', 'PDF parse timed out'));
      }, PARSE_TIMEOUT_MS);
    });
    return await Promise.race([parsePromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    try {
      await parser.destroy();
    } catch {
      // Ignore cleanup failures; the typed error above is what callers see.
    }
  }
}

async function parseResumePdf(buffer) {
  assertPdfMagic(buffer);

  let result;
  try {
    result = await parseWithTimeout(buffer);
  } catch (err) {
    if (err && (err.name === 'NOT_PDF' || err.name === 'TIMEOUT' || err.name === 'NO_TEXT')) {
      throw err;
    }
    throw parseError('UNREADABLE', 'Could not read this PDF');
  }

  const rawText = result && result.text != null ? String(result.text) : '';
  const text = collapseControls(rawText).slice(0, MAX_CHARS);
  if (!text) {
    throw parseError('NO_TEXT', 'No readable text found');
  }

  const pages =
    result && Array.isArray(result.pages)
      ? result.pages.length
      : typeof result?.total === 'number'
        ? Math.min(result.total, MAX_PAGES)
        : 0;

  return { text, pages };
}

module.exports = {
  parseResumePdf,
  MAX_PAGES,
  MAX_CHARS,
  PARSE_TIMEOUT_MS,
};
