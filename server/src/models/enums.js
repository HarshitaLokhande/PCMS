// Enumerations from docs/data_model.md section 2.
// Allowed transitions between status values live in docs/state_sequence.md.

const ROLES = Object.freeze(['admin', 'po', 'coordinator', 'volunteer', 'student', 'training']);

const DRIVE_LEVELS = Object.freeze(['university', 'department']);

const DRIVE_STATUSES = Object.freeze(['Draft', 'Open', 'Closed', 'InProgress', 'Completed']);

const APPLICATION_STATUSES = Object.freeze([
  'Applied',
  'Shortlisted',
  'InRound',
  'Selected',
  'Rejected',
  'Withdrawn',
  'NoShow',
]);

const REVIEW_STATUSES = Object.freeze(['NotRequired', 'Pending', 'Approved', 'Rejected']);

const ELIGIBILITY_STATUSES = Object.freeze(['Eligible', 'NotEligible', 'RequiresReview']);

const ROUND_RESULTS = Object.freeze(['Pending', 'Cleared', 'Rejected']);

const ROUND_ATTENDANCE = Object.freeze(['NotRecorded', 'Present', 'Absent']);

const OFFER_TYPES = Object.freeze(['fulltime', 'internship', 'ppo']);

const OFFER_STATUSES = Object.freeze([
  'Selected',
  'OfferLetterReceived',
  'Accepted',
  'Declined',
  'CancelledByCompany',
]);

const DEBARMENT_STATUSES = Object.freeze(['Proposed', 'Confirmed', 'Waived', 'Expired']);

const DEBARMENT_REASONS = Object.freeze(['withdrawal', 'no_show', 'misrepresentation', 'other']);

const QUEUE_STATUSES = Object.freeze([
  'NotArrived',
  'CalledToWaitingRoom',
  'Ongoing',
  'Completed',
  'Absent',
]);

const INTERVIEW_MODES = Object.freeze(['online', 'offline', 'hybrid']);

const DECLARATION_CHOICES = Object.freeze(['agree', 'do_not_agree']);

const ASSIGNMENT_FUNCTIONS = Object.freeze([
  'registration_verification',
  'assessment',
  'interview_rooms',
  'movement_attendance',
  'results_status',
  'company_communication',
]);

const MODERATION_STATUSES = Object.freeze(['Pending', 'Approved', 'Rejected']);

const NOTIFICATION_TYPES = Object.freeze([
  'drive_new',
  'registration_closing',
  'application_received',
  'shortlist',
  'interview_scheduled',
  'queue_status',
  'result',
  'offer_choice_deadline',
  'offer_fallback_applied',
  'debarment_set',
  'assignment',
  'criteria_unlocked',
  'review_pending',
]);

module.exports = {
  ROLES,
  DRIVE_LEVELS,
  DRIVE_STATUSES,
  APPLICATION_STATUSES,
  REVIEW_STATUSES,
  ELIGIBILITY_STATUSES,
  ROUND_RESULTS,
  ROUND_ATTENDANCE,
  OFFER_TYPES,
  OFFER_STATUSES,
  DEBARMENT_STATUSES,
  DEBARMENT_REASONS,
  QUEUE_STATUSES,
  INTERVIEW_MODES,
  DECLARATION_CHOICES,
  ASSIGNMENT_FUNCTIONS,
  MODERATION_STATUSES,
  NOTIFICATION_TYPES,
};
