// Host allowlist for the load test script (D286).

function isAllowedLoadTestHost(baseUrl, allowRemote = false) {
  if (allowRemote === true) return true;
  if (baseUrl == null || typeof baseUrl !== 'string' || baseUrl.trim() === '') return false;

  try {
    const { hostname } = new URL(baseUrl);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

module.exports = { isAllowedLoadTestHost };
