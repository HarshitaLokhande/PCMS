// Secret scan for tracked files and git history (D285, NFR-1).
// Prints only pattern names, file paths and short commit hashes — never matched values.

const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { findSecrets } = require('./secretPatterns');

const MAX_FILE_BYTES = 1024 * 1024;
const HISTORY_BYTE_LIMIT = 200 * 1024 * 1024;
const BINARY_SAMPLE = 8000;

function scanText(text, label) {
  const names = findSecrets(text);
  return names.map((name) => ({ label, name }));
}

function gitAvailable() {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function repoRootFromCwd() {
  return execFileSync('git', ['rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
    cwd: process.cwd(),
  }).trim();
}

function listTrackedFiles(root) {
  const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: root });
  return out.split('\0').filter(Boolean);
}

function basenameOf(filePath) {
  return path.basename(filePath.replace(/\\/g, '/'));
}

function normalizedPath(filePath) {
  return filePath.replace(/\\/g, '/');
}

function isEnvExample(filePath) {
  return basenameOf(filePath) === '.env.example';
}

function isTestsPath(filePath) {
  const n = normalizedPath(filePath);
  return n === 'tests' || n.startsWith('tests/') || n.includes('/tests/');
}

function isForbiddenTrackedPath(filePath) {
  const base = basenameOf(filePath);
  const n = normalizedPath(filePath);

  if (base === '.env') return true;
  if (base.startsWith('.env.') && base !== '.env.example') return true;
  if (base === 'student-credentials.csv' || base === 'students.csv') return true;
  if (base.endsWith('.pem') || base.endsWith('.key')) return true;
  if (n === 'node_modules' || n.startsWith('node_modules/') || n.includes('/node_modules/')) return true;
  if (n === 'dist' || n.startsWith('dist/') || n.includes('/dist/')) return true;
  return false;
}

function shouldSkipContentScan(filePath) {
  const base = basenameOf(filePath);
  if (base === 'package-lock.json') return true;
  if (isEnvExample(filePath)) return true;
  if (isTestsPath(filePath)) return true;
  return false;
}

function looksBinary(buffer) {
  const sample = buffer.subarray(0, Math.min(buffer.length, BINARY_SAMPLE));
  for (let i = 0; i < sample.length; i += 1) {
    if (sample[i] === 0) return true;
  }
  return false;
}

function checkForbiddenTracked(files) {
  return files.filter(isForbiddenTrackedPath).map((file) => ({
    kind: 'tracked_forbidden',
    file,
  }));
}

function scanTrackedFiles(root, files) {
  const findings = [];

  for (const file of files) {
    if (shouldSkipContentScan(file)) continue;

    const absolute = path.join(root, file);
    let stat;
    try {
      stat = fs.statSync(absolute);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;

    let buffer;
    try {
      buffer = fs.readFileSync(absolute);
    } catch {
      continue;
    }
    if (looksBinary(buffer)) continue;

    const text = buffer.toString('utf8');
    for (const hit of scanText(text, file)) {
      findings.push({ kind: 'tracked_content', file: hit.label, name: hit.name });
    }
  }

  return findings;
}

function checkEverAddedSecrets(root) {
  const out = execFileSync(
    'git',
    ['log', '--all', '--diff-filter=A', '--name-only', '--pretty=format:'],
    { encoding: 'utf8', cwd: root, maxBuffer: 50 * 1024 * 1024 }
  );

  const findings = [];
  const seen = new Set();
  for (const line of out.split(/\r?\n/)) {
    const file = line.trim();
    if (!file || seen.has(file)) continue;
    seen.add(file);
    const base = basenameOf(file);
    if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
      findings.push({ kind: 'history_added', file, name: 'env_file' });
    } else if (base === 'student-credentials.csv' || base === 'students.csv') {
      findings.push({ kind: 'history_added', file, name: 'credentials_csv' });
    }
  }
  return findings;
}

function scanGitHistory(root) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'git',
      ['log', '--all', '-p', '--no-color'],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let bytesRead = 0;
    let leftover = '';
    let commit = null;
    let filePath = null;
    const findings = [];
    const seen = new Set();
    let settled = false;

    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(result);
    };

    const noteFinding = (c, f, name) => {
      const key = `${c}|${f}|${name}`;
      if (seen.has(key)) return;
      seen.add(key);
      findings.push({
        kind: 'history_content',
        commit: c.slice(0, 8),
        file: f,
        name,
      });
    };

    const handleLine = (line) => {
      if (line.startsWith('commit ')) {
        commit = line.slice(7).trim().split(/\s/)[0] || null;
        filePath = null;
        return;
      }
      if (line.startsWith('diff --git ')) {
        const parts = line.split(' ');
        const b = parts.find((p) => p.startsWith('b/'));
        filePath = b ? b.slice(2) : null;
        return;
      }
      if (line.startsWith('+++ ')) {
        const rest = line.slice(4).trim();
        if (rest.startsWith('b/')) filePath = rest.slice(2);
        else if (rest !== '/dev/null') filePath = rest;
        return;
      }
      if (!commit || !filePath) return;
      if (isEnvExample(filePath) || isTestsPath(filePath)) return;
      if (!line.startsWith('+') || line.startsWith('+++')) return;

      const added = line.slice(1);
      for (const name of findSecrets(added)) {
        noteFinding(commit, filePath, name);
      }
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      bytesRead += Buffer.byteLength(chunk, 'utf8');
      if (bytesRead > HISTORY_BYTE_LIMIT) {
        child.kill('SIGTERM');
        finish(new Error('Git history scan exceeded the 200 MB limit'));
        return;
      }

      leftover += chunk;
      const lines = leftover.split(/\r?\n/);
      leftover = lines.pop() || '';
      for (const line of lines) handleLine(line);
    });

    child.stderr.on('data', () => {
      // Ignore progress noise; failures surface via exit code.
    });

    child.on('error', (err) => finish(err));
    child.on('close', (code) => {
      if (leftover) handleLine(leftover);
      if (code !== 0 && code !== null && findings.length === 0 && bytesRead === 0) {
        finish(new Error(`git log failed with exit code ${code}`));
        return;
      }
      finish(null, findings);
    });
  });
}

function printSummary(allFindings) {
  if (allFindings.length === 0) {
    console.log('Secret scan: CLEAN (0 findings).');
    return;
  }

  console.log(`Secret scan: FAILED (${allFindings.length} finding(s)).`);
  for (const f of allFindings) {
    if (f.kind === 'tracked_forbidden') {
      console.log(`- tracked forbidden file: ${f.file}`);
    } else if (f.kind === 'tracked_content') {
      console.log(`- tracked file ${f.file}: pattern ${f.name}`);
    } else if (f.kind === 'history_added') {
      console.log(`- ever added (${f.name}): ${f.file}`);
    } else if (f.kind === 'history_content') {
      console.log(`- commit ${f.commit} file ${f.file}: pattern ${f.name}`);
    }
  }
}

async function main() {
  if (!gitAvailable()) {
    console.error('Secret scan: git is not available.');
    process.exit(2);
  }

  let root;
  try {
    root = repoRootFromCwd();
  } catch {
    console.error('Secret scan: git is not available or this is not a git repository.');
    process.exit(2);
  }

  const files = listTrackedFiles(root);
  const findings = [
    ...checkForbiddenTracked(files),
    ...scanTrackedFiles(root, files),
    ...checkEverAddedSecrets(root),
    ...(await scanGitHistory(root)),
  ];

  printSummary(findings);
  process.exit(findings.length > 0 ? 1 : 0);
}

module.exports = { scanText, findSecrets, isForbiddenTrackedPath, shouldSkipContentScan };

if (require.main === module) {
  main().catch((err) => {
    console.error(`Secret scan failed: ${err.message}`);
    process.exit(1);
  });
}
