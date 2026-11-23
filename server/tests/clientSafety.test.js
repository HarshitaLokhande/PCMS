/**
 * Day 11 client safety scan (D281, blueprint item 16).
 * Reads client/src from the sibling client folder; skips cleanly when it is missing.
 */
const fs = require('fs');
const path = require('path');

const CLIENT_SRC = path.resolve(__dirname, '../../client/src');
const CLIENT_INDEX = path.resolve(__dirname, '../../client/index.html');

// Token lives only in the dedicated storage module (Day 3B / D281).
const ALLOWED_STORAGE = Object.freeze(['utils/tokenStorage.js']);

// console.error / console.warn are allowed only in files listed here (none today).
const ALLOWED_CONSOLE = Object.freeze([]);

const FORBIDDEN_CALLS = [
  'dangerouslySetInnerHTML',
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'document.write',
  'eval(',
  'new Function(',
];

const FORBIDDEN_CONSOLE = ['console.log', 'console.debug', 'console.info', 'console.dir'];

function walkJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(full, out);
      continue;
    }
    if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.jsx'))) {
      out.push(full);
    }
  }
  return out;
}

function relFromSrc(filePath) {
  return path.relative(CLIENT_SRC, filePath).split(path.sep).join('/');
}

function lineOf(content, index) {
  return content.slice(0, index).split(/\r?\n/).length;
}

function findOccurrences(content, needle) {
  const hits = [];
  let from = 0;
  while (from < content.length) {
    const at = content.indexOf(needle, from);
    if (at === -1) break;
    hits.push(at);
    from = at + needle.length;
  }
  return hits;
}

describe('client safety scan (D281)', () => {
  it('scans client/src for XSS sinks, console noise, blank-target rel, and storage use', () => {
    if (!fs.existsSync(CLIENT_SRC)) {
      // Clear skip so the suite still reports why it did not run.
      // eslint-disable-next-line no-console
      console.warn('clientSafety: client/src not found; skipping scan');
      return;
    }

    const files = walkJsFiles(CLIENT_SRC);
    expect(files.length).toBeGreaterThan(0);

    const failures = [];

    for (const file of files) {
      const rel = relFromSrc(file);
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split(/\r?\n/);

      for (const needle of FORBIDDEN_CALLS) {
        for (const at of findOccurrences(content, needle)) {
          failures.push(`${rel}:${lineOf(content, at)} forbidden ${needle}`);
        }
      }

      for (const needle of FORBIDDEN_CONSOLE) {
        for (const at of findOccurrences(content, needle)) {
          failures.push(`${rel}:${lineOf(content, at)} forbidden ${needle}`);
        }
      }

      if (!ALLOWED_CONSOLE.includes(rel)) {
        for (const needle of ['console.error', 'console.warn']) {
          for (const at of findOccurrences(content, needle)) {
            failures.push(`${rel}:${lineOf(content, at)} console.${needle.split('.')[1]} not on ALLOWED_CONSOLE`);
          }
        }
      }

      // Same tag: scan a window around target="_blank" so multi-line JSX attributes still count.
      for (const at of findOccurrences(content, 'target="_blank"')) {
        const before = content.slice(Math.max(0, at - 120), at);
        const open = Math.max(before.lastIndexOf('<'), before.lastIndexOf('('));
        const from = open >= 0 ? Math.max(0, at - 120) + open : Math.max(0, at - 120);
        const after = content.slice(at, Math.min(content.length, at + 200));
        const closeAngle = after.indexOf('>');
        const closeParen = after.indexOf(')');
        let end = at + 200;
        if (closeAngle >= 0) end = Math.min(end, at + closeAngle + 1);
        if (closeParen >= 0) end = Math.min(end, at + closeParen + 1);
        const tag = content.slice(from, end);
        const relOk =
          /rel\s*=\s*["'][^"']*noopener[^"']*noreferrer[^"']*["']/i.test(tag) ||
          /rel\s*=\s*["'][^"']*noreferrer[^"']*noopener[^"']*["']/i.test(tag);
        if (!relOk) {
          failures.push(
            `${rel}:${lineOf(content, at)} target="_blank" without rel containing noopener and noreferrer`
          );
        }
      }

      const usesStorage =
        content.includes('localStorage') || content.includes('sessionStorage');
      if (usesStorage && !ALLOWED_STORAGE.includes(rel)) {
        failures.push(`${rel}: localStorage/sessionStorage outside ALLOWED_STORAGE`);
      }

      if (usesStorage) {
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          if (
            /(localStorage|sessionStorage)\.[sS]etItem\s*\(\s*['"][^'"]*password/i.test(line) ||
            /(localStorage|sessionStorage)\.[sS]etItem\s*\(\s*['"][^'"]*temporaryPassword/i.test(
              line
            ) ||
            /setItem\s*\([^)]*(password|temporaryPassword)/i.test(line)
          ) {
            failures.push(`${rel}:${i + 1} must not store password or temporaryPassword in storage`);
          }
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('requires referrer meta and no inline script in client/index.html', () => {
    if (!fs.existsSync(CLIENT_INDEX)) {
      // eslint-disable-next-line no-console
      console.warn('clientSafety: client/index.html not found; skipping');
      return;
    }

    const html = fs.readFileSync(CLIENT_INDEX, 'utf8');
    expect(html).toMatch(/<meta\s+name=["']referrer["']\s+content=["']no-referrer["']\s*\/?>/i);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i);
  });
});
