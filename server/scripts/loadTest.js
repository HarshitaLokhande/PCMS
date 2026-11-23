// Light load test against a running API (D286, NFR-6).
// Never prints tokens, passwords or response bodies.

const { isAllowedLoadTestHost } = require('./lib/loadHost');
const { percentile } = require('./lib/loadStats');

const DEFAULT_BASE = 'http://localhost:5000';
const DEFAULT_CONCURRENCY = 50;
const DEFAULT_ROUNDS = 10;
const REQUEST_TIMEOUT_MS = 15000;
const P95_LIMIT_MS = 500;

const CREDENTIAL_VARS = [
  'LOAD_ADMIN_EMAIL',
  'LOAD_ADMIN_PASSWORD',
  'LOAD_PO_EMAIL',
  'LOAD_PO_PASSWORD',
  'LOAD_STUDENT_EMAIL',
  'LOAD_STUDENT_PASSWORD',
];

function parseArgs(argv) {
  const options = {
    base: DEFAULT_BASE,
    concurrency: DEFAULT_CONCURRENCY,
    rounds: DEFAULT_ROUNDS,
    allowRemote: false,
  };

  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--allow-remote') {
      options.allowRemote = true;
      continue;
    }
    if (arg === '--base') {
      options.base = argv[i + 1] || '';
      i += 1;
      continue;
    }
    if (arg === '--concurrency') {
      options.concurrency = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (arg === '--rounds') {
      options.rounds = Number(argv[i + 1]);
      i += 1;
      continue;
    }
  }

  if (!Number.isInteger(options.concurrency) || options.concurrency < 1) {
    throw new Error('--concurrency must be a positive integer');
  }
  if (!Number.isInteger(options.rounds) || options.rounds < 1) {
    throw new Error('--rounds must be a positive integer');
  }
  if (!options.base) {
    throw new Error('--base is required');
  }

  return options;
}

function readCredentials() {
  const missing = CREDENTIAL_VARS.filter((name) => {
    const value = process.env[name];
    return value === undefined || String(value).trim() === '';
  });
  if (missing.length > 0) {
    throw new Error(`Missing environment variable(s): ${missing.join(', ')}`);
  }
  return {
    admin: { email: process.env.LOAD_ADMIN_EMAIL, password: process.env.LOAD_ADMIN_PASSWORD },
    po: { email: process.env.LOAD_PO_EMAIL, password: process.env.LOAD_PO_PASSWORD },
    student: { email: process.env.LOAD_STUDENT_EMAIL, password: process.env.LOAD_STUDENT_PASSWORD },
  };
}

async function login(base, email, password) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Login failed for a role (HTTP ${res.status})`);
    }
    const body = await res.json();
    const token = body?.data?.token;
    const user = body?.data?.user;
    const userId = user?._id ?? user?.id;
    if (!token || !userId) {
      throw new Error('Login response did not include a token and user id');
    }
    return { token, userId: String(userId) };
  } finally {
    clearTimeout(timer);
  }
}

async function timedGet(url, token) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let status = 0;
  let timedOut = false;
  let rateLimited = false;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    status = res.status;
    if (status === 429) rateLimited = true;
    // Drain without printing.
    await res.arrayBuffer().catch(() => {});
  } catch (err) {
    timedOut = err && (err.name === 'AbortError' || /aborted/i.test(String(err.message)));
    status = 0;
  } finally {
    clearTimeout(timer);
  }

  const ms = Date.now() - started;
  const ok = !timedOut && status >= 200 && status < 300;
  return { ms, ok, timedOut, rateLimited, status };
}

async function runRoute(base, token, path, concurrency, rounds) {
  const url = `${base}${path}`;
  const times = [];
  let errors = 0;
  let rateLimited = 0;

  for (let round = 0; round < rounds; round += 1) {
    const batch = Array.from({ length: concurrency }, () => timedGet(url, token));
    const results = await Promise.all(batch);
    for (const result of results) {
      times.push(result.ms);
      if (!result.ok) errors += 1;
      if (result.rateLimited) rateLimited += 1;
    }
  }

  return {
    path,
    requests: times.length,
    errors,
    rateLimited,
    p50: Math.round(percentile(times, 50)),
    p95: Math.round(percentile(times, 95)),
    max: Math.round(Math.max(...times)),
  };
}

function printTable(rows) {
  const header = [
    'route'.padEnd(36),
    'reqs'.padStart(6),
    'errors'.padStart(8),
    'p50'.padStart(8),
    'p95'.padStart(8),
    'max'.padStart(8),
  ].join(' ');
  console.log(header);
  console.log('-'.repeat(header.length));
  for (const row of rows) {
    console.log(
      [
        row.path.padEnd(36),
        String(row.requests).padStart(6),
        String(row.errors).padStart(8),
        String(row.p50).padStart(8),
        String(row.p95).padStart(8),
        String(row.max).padStart(8),
      ].join(' ')
    );
  }
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  if (!isAllowedLoadTestHost(options.base, options.allowRemote)) {
    console.error(
      'Refusing to run: base host is not localhost or 127.0.0.1. Pass --allow-remote to override.'
    );
    process.exit(1);
  }

  let credentials;
  try {
    credentials = readCredentials();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  const base = options.base.replace(/\/$/, '');
  console.log(
    `Load test base=${base} concurrency=${options.concurrency} rounds=${options.rounds}`
  );

  let admin;
  let po;
  let student;
  try {
    admin = await login(base, credentials.admin.email, credentials.admin.password);
    po = await login(base, credentials.po.email, credentials.po.password);
    student = await login(base, credentials.student.email, credentials.student.password);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  const routes = [
    { role: 'admin', token: admin.token, path: '/api/drives' },
    { role: 'admin', token: admin.token, path: '/api/students' },
    { role: 'admin', token: admin.token, path: '/api/audit' },
    { role: 'admin', token: admin.token, path: '/api/analytics/overview' },
    { role: 'admin', token: admin.token, path: '/api/analytics/drives' },
    { role: 'po', token: po.token, path: '/api/drives' },
    { role: 'po', token: po.token, path: '/api/students' },
    { role: 'student', token: student.token, path: '/api/drives' },
    { role: 'student', token: student.token, path: '/api/applications/mine' },
    { role: 'student', token: student.token, path: '/api/notifications' },
    {
      role: 'student',
      token: student.token,
      path: `/api/students/${student.userId}/offers`,
    },
  ];

  const rows = [];
  let saw429 = false;

  for (const route of routes) {
    const label = `${route.role} ${route.path}`;
    const result = await runRoute(base, route.token, route.path, options.concurrency, options.rounds);
    if (result.rateLimited > 0) saw429 = true;
    rows.push({
      path: label,
      requests: result.requests,
      errors: result.errors,
      p50: result.p50,
      p95: result.p95,
      max: result.max,
    });
  }

  printTable(rows);

  if (saw429) {
    console.log('Note: one or more requests returned HTTP 429 (rate limited); counted as errors.');
  }

  const failed = rows.filter((row) => row.errors > 0 || row.p95 >= P95_LIMIT_MS);
  if (failed.length === 0) {
    console.log('PASS');
    process.exit(0);
  }

  console.log(`FAIL: ${failed.map((row) => row.path).join('; ')}`);
  process.exit(1);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`Load test failed: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { parseArgs, readCredentials };
