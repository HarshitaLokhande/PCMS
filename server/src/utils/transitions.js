// Allowed status changes, copied from docs/state_sequence.md (Allowed-Transition Maps). Anything else is 409.
const { conflict } = require('./AppError');

const freezeMap = (map) =>
  Object.freeze(Object.fromEntries(Object.entries(map).map(([from, to]) => [from, Object.freeze(to)])));

const DRIVE_TRANSITIONS = freezeMap({
  Draft: ['Open'],
  Open: ['Closed'],
  Closed: ['InProgress', 'Open'], // Open only if registrationReopen is enabled
  InProgress: ['Completed'],
  Completed: [],
});

const APPLICATION_TRANSITIONS = freezeMap({
  Applied: ['Shortlisted', 'Rejected', 'Withdrawn', 'NoShow'],
  Shortlisted: ['InRound', 'Selected', 'Rejected', 'Withdrawn', 'NoShow'],
  InRound: ['Selected', 'Rejected', 'Withdrawn', 'NoShow'],
  Selected: [],
  Rejected: [],
  Withdrawn: [],
  NoShow: [],
});

const OFFER_TRANSITIONS = freezeMap({
  Selected: ['OfferLetterReceived', 'Declined', 'CancelledByCompany'],
  OfferLetterReceived: ['Accepted', 'Declined', 'CancelledByCompany'],
  Accepted: ['Declined', 'CancelledByCompany'],
  Declined: [],
  CancelledByCompany: [],
});

const DEBARMENT_TRANSITIONS = freezeMap({
  Proposed: ['Confirmed', 'Waived'],
  Confirmed: ['Expired', 'Waived'],
  Waived: [],
  Expired: [],
});

const QUEUE_TRANSITIONS = freezeMap({
  NotArrived: ['CalledToWaitingRoom', 'Absent'],
  CalledToWaitingRoom: ['Ongoing', 'Absent'],
  Ongoing: ['Completed'],
  Absent: ['CalledToWaitingRoom'],
  Completed: [],
});

function assertTransition(map, from, to, label = 'record') {
  const allowed = Object.hasOwn(map, from) ? map[from] : [];
  if (!allowed.includes(to)) throw conflict(`A ${label} cannot move from ${from} to ${to}`);
}

module.exports = {
  DRIVE_TRANSITIONS,
  APPLICATION_TRANSITIONS,
  OFFER_TRANSITIONS,
  DEBARMENT_TRANSITIONS,
  QUEUE_TRANSITIONS,
  assertTransition,
};
