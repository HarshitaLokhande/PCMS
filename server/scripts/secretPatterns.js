// Pure secret pattern matcher (D285). Returns pattern names only — never matched text.

const PLACEHOLDER_EXACT = new Set(['changeme', 'xxxx', 'example', 'replace-me']);

function isPlaceholder(value) {
  if (value == null) return true;
  const raw = String(value).trim().replace(/^['"]|['"]$/g, '');
  if (raw === '') return true;
  if (raw.length < 8) return true;
  const lower = raw.toLowerCase();
  if (PLACEHOLDER_EXACT.has(lower)) return true;
  if (lower.startsWith('your-')) return true;
  if (/^<[^>]+>$/.test(raw)) return true;
  if (/<[^>]+>/.test(raw)) return true;
  return false;
}

const ENV_ASSIGNMENT_NAMES = new Set(['JWT_SECRET', 'SMTP_PASS', 'SEED_DEMO_PASSWORD', 'MONGODB_URI']);

const SECRET_PATTERNS = [
  {
    name: 'mongodb_connection_string',
    regex: /mongodb(\+srv)?:\/\/([^:/\s"'`]+):([^@\s"'`]+)@/gi,
  },
  {
    name: 'JWT_SECRET',
    regex: /\bJWT_SECRET\s*[=:]\s*["']?([^\s"'`]+)/gi,
  },
  {
    name: 'SMTP_PASS',
    regex: /\bSMTP_PASS\s*[=:]\s*["']?([^\s"'`]+)/gi,
  },
  {
    name: 'SEED_DEMO_PASSWORD',
    regex: /\bSEED_DEMO_PASSWORD\s*[=:]\s*["']?([^\s"'`]+)/gi,
  },
  {
    name: 'MONGODB_URI',
    regex: /\bMONGODB_URI\s*[=:]\s*["']?([^\s"'`]+)/gi,
  },
  {
    name: 'private_key_block',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g,
  },
  {
    name: 'jwt_token',
    regex: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  },
  {
    name: 'aws_access_key_id',
    regex: /\bAKIA[A-Z0-9]{16}\b/g,
  },
];

function findSecrets(text) {
  if (typeof text !== 'string' || text.length === 0) return [];

  const found = [];
  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    let hit = false;

    if (ENV_ASSIGNMENT_NAMES.has(name)) {
      let match;
      while ((match = regex.exec(text)) !== null) {
        if (!isPlaceholder(match[1])) {
          hit = true;
          break;
        }
      }
    } else if (name === 'mongodb_connection_string') {
      let match;
      while ((match = regex.exec(text)) !== null) {
        const user = match[2];
        const password = match[3];
        // Short usernames (e.g. "admin") are normal; only the password / <...> placeholders skip.
        const userIsAnglePlaceholder = /^<[^>]+>$/.test(String(user).trim()) || /<[^>]+>/.test(String(user));
        if (!userIsAnglePlaceholder && !isPlaceholder(password)) {
          hit = true;
          break;
        }
      }
    } else if (regex.test(text)) {
      hit = true;
    }

    if (hit) found.push(name);
  }

  return found;
}

module.exports = { SECRET_PATTERNS, findSecrets, isPlaceholder };
