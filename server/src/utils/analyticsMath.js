// Pure analytics helpers (D231, D232). No database access.

const { CHOICE_TYPES, CHOICE_STATUSES } = require('../services/offerChoiceService');

// Offers of ONE student. Final choice wins; otherwise the only active fulltime/ppo offer (D231, D142).
function pickFinalOffer(offers) {
  const active = (offers || []).filter(
    (offer) => CHOICE_TYPES.includes(offer.type) && CHOICE_STATUSES.includes(offer.status)
  );
  const finalOne = active.find((offer) => offer.isFinal === true);
  if (finalOne) return finalOne;
  if (active.length === 1) return active[0];
  return null;
}

function median(numbers) {
  const values = (numbers || []).filter((n) => typeof n === 'number' && Number.isFinite(n)).slice().sort((a, b) => a - b);
  if (values.length === 0) return null;
  const mid = Math.floor(values.length / 2);
  if (values.length % 2 === 1) return values[mid];
  return (values[mid - 1] + values[mid]) / 2;
}

function round2(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

// One decimal place; 0 when the whole is 0 (D230).
function percent(part, whole) {
  if (!whole || whole === 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

// Application funnel counts (D232). History-based; shortlisted survives a later Rejected.
function countFunnel(applications) {
  let applied = 0;
  let shortlisted = 0;
  let interviewed = 0;
  let selected = 0;

  for (const application of applications || []) {
    applied += 1;
    const history = application.statusHistory || [];
    const historyStatuses = history.map((entry) => entry.status);
    if (historyStatuses.includes('Shortlisted')) shortlisted += 1;
    const rounds = application.rounds || [];
    if (historyStatuses.includes('InRound') || rounds.some((round) => round.attendance === 'Present')) {
      interviewed += 1;
    }
    if (application.status === 'Selected' || historyStatuses.includes('Selected')) selected += 1;
  }

  return { applied, shortlisted, interviewed, selected };
}

module.exports = { pickFinalOffer, median, round2, percent, countFunnel };
