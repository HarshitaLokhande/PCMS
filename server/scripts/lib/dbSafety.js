// Database-name safety for load seed / remove scripts (D286). Never logs the URI.

function databaseNameFromUri(uri) {
  if (uri == null || typeof uri !== 'string') return '';
  const trimmed = uri.trim();
  if (!trimmed) return '';

  try {
    const withoutQuery = trimmed.split('?')[0];
    const slash = withoutQuery.lastIndexOf('/');
    if (slash === -1 || slash === withoutQuery.length - 1) return '';
    return decodeURIComponent(withoutQuery.slice(slash + 1));
  } catch {
    return '';
  }
}

function isSafeDatabaseName(name) {
  if (name == null || typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (/prod/i.test(trimmed)) return false;
  return /(_dev|_loadtest)$/.test(trimmed);
}

function assertSafeDatabaseName(name) {
  if (isSafeDatabaseName(name)) return;
  throw new Error(
    'Refusing to run: the database name must end with _dev or _loadtest and must not contain "prod".'
  );
}

module.exports = { databaseNameFromUri, isSafeDatabaseName, assertSafeDatabaseName };
