// Latency helpers for the load test script (D286).

function percentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  if (typeof p !== 'number' || Number.isNaN(p)) return 0;

  const sorted = [...values].sort((a, b) => a - b);
  if (p <= 0) return sorted[0];
  if (p >= 100) return sorted[sorted.length - 1];

  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

module.exports = { percentile };
