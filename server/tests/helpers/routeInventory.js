const fs = require('fs');
const path = require('path');

const SAMPLE_OBJECT_ID = 'a'.repeat(24);
const PARAM_PATTERN = /:([A-Za-z_][A-Za-z0-9_]*)/g;

function joinPaths(base, segment) {
  if (!segment || segment === '/') return base || '/';
  const left = (base || '').replace(/\/+$/, '') || '';
  const right = segment.startsWith('/') ? segment : `/${segment}`;
  const combined = `${left}${right}`.replace(/\/{2,}/g, '/');
  return combined || '/';
}

function replaceParams(routePath) {
  return routePath.replace(PARAM_PATTERN, SAMPLE_OBJECT_ID);
}

// Express 5 does not store mount paths on layers; recover them by probing matchers (D277).
function loadMountCandidates() {
  const roots = [
    path.join(__dirname, '../../src/app.js'),
    path.join(__dirname, '../../src/routes/index.js'),
  ];
  const routeDir = path.join(__dirname, '../../src/routes');
  const files = fs
    .readdirSync(routeDir)
    .filter((name) => name.endsWith('Routes.js') || name === 'index.js')
    .map((name) => path.join(routeDir, name));

  const candidates = new Set(['/api']);
  for (const file of [...roots, ...files]) {
    const src = fs.readFileSync(file, 'utf8');
    for (const match of src.matchAll(/\.use\(\s*['`]([^'`]+)['`]/g)) {
      candidates.add(match[1]);
    }
  }
  return [...candidates];
}

function mountPathOf(layer, candidates) {
  if (layer.slash) return '';
  if (!layer.matchers || layer.matchers.length === 0) return '';

  const matcher = layer.matchers[0];
  for (const candidate of candidates) {
    const direct = matcher(candidate);
    if (direct && direct.path === candidate) return candidate;
    const nested = matcher(`${candidate}/_`);
    if (nested && nested.path === candidate) return candidate;
  }
  return '';
}

function walkStack(stack, prefix, candidates, out) {
  if (!stack) return;

  for (const layer of stack) {
    if (layer.route) {
      const routePath = joinPaths(prefix, layer.route.path);
      const methods = Object.keys(layer.route.methods).filter((method) => layer.route.methods[method]);
      for (const method of methods) {
        out.push({
          method: method.toUpperCase(),
          path: replaceParams(routePath),
        });
      }
      continue;
    }

    if (layer.name === 'router' && layer.handle && layer.handle.stack) {
      const mount = mountPathOf(layer, candidates);
      walkStack(layer.handle.stack, joinPaths(prefix, mount), candidates, out);
    }
  }
}

/**
 * Walks the Express 5 app router (including nested routers) and returns
 * { method, path } with every :param replaced by a valid 24-hex id.
 */
function listRoutes(app) {
  const router = app.router || app._router;
  if (!router || !router.stack) return [];

  const candidates = loadMountCandidates();
  const out = [];
  walkStack(router.stack, '', candidates, out);

  const seen = new Set();
  return out.filter((entry) => {
    const key = `${entry.method} ${entry.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

module.exports = { listRoutes, SAMPLE_OBJECT_ID, replaceParams, joinPaths };
