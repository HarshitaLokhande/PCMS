// Pure eligibility engine (ENG-1 to ENG-11, D111 to D115). Requires nothing, never mutates its
// inputs and never reads the clock: the current time comes in as student.now.

const STATUS = Object.freeze({
  ELIGIBLE: 'Eligible',
  NOT_ELIGIBLE: 'NotEligible',
  REQUIRES_REVIEW: 'RequiresReview',
});

const REQUIRED_POLICY = Object.freeze([
  'onePerOffer',
  'rejectedOfferStillPlaced',
  'companyCancelUnblocks',
  'internshipBlocksFullTime',
  'dreamAllowedDuringInternship',
  'dreamMode',
  'maxDreamOffers',
  'maxActiveBacklogsDefault',
]);
const NULLABLE_POLICY = Object.freeze(['maxDreamOffers']);

const CANCELLED = 'CancelledByCompany';
const DECLINED = 'Declined';
const DREAM_MODE_CPC_FLAG = 'cpcFlag';

const idOf = (value) => (value === null || value === undefined ? '' : String(value).toLowerCase());
const isSet = (value) => value !== null && value !== undefined;
const reason = (code, message) => ({ code, message });

const readPolicy = (policy) => {
  if (!policy || typeof policy !== 'object') throw new Error('Policy settings are missing');
  for (const key of REQUIRED_POLICY) {
    const value = policy[key];
    if (value === undefined || (value === null && !NULLABLE_POLICY.includes(key))) {
      throw new Error(`Policy setting "${key}" is missing`);
    }
  }
  return policy;
};

const timeOf = (value) => (value instanceof Date ? value.getTime() : new Date(value).getTime());

const readNow = (student) => {
  const now = isSet(student.now) ? timeOf(student.now) : NaN;
  if (Number.isNaN(now)) throw new Error('student.now must be a valid date');
  return now;
};

// Step 1: semesters completed and the season declaration accepted for this drive's session (D113).
const checkReadiness = (student, drive) => {
  const reasons = [];
  if (!(student.completedSemesters >= student.placementStartsAfterSemester)) {
    reasons.push(
      reason(
        'SEMESTERS_INCOMPLETE',
        `Completed ${student.completedSemesters} semesters; placement starts after semester ${student.placementStartsAfterSemester}`
      )
    );
  }
  const declaration = student.declaration;
  if (!declaration) {
    reasons.push(reason('DECLARATION_MISSING', 'The season declaration has not been submitted'));
  } else if (declaration.choice !== 'agree') {
    reasons.push(reason('DECLARATION_NOT_AGREED', 'The season declaration was not accepted with agree'));
  } else if (idOf(declaration.sessionId) !== idOf(drive.sessionId)) {
    reasons.push(reason('DECLARATION_OTHER_SESSION', "The season declaration is for a different session than this drive's"));
  }
  return reasons;
};

// Step 2: a confirmed debarment with drives still to count.
const checkDebarment = (student) => {
  const active = (student.debarments || []).find((d) => d.status === 'Confirmed' && d.drivesRemaining > 0);
  if (!active) return [];
  return [reason('DEBARRED', `Debarred for ${active.drivesRemaining} more drive(s)`)];
};

// Step 4: company criteria for the student's target (D115). These are final (ENG-4).
const checkCriteria = (student, target, policy) => {
  if (!target) {
    return [reason('TARGET_NOT_MATCHED', 'This drive has no target for your programme and year of passing')];
  }
  if (idOf(target.programmeId) !== idOf(student.programmeId)) {
    return [reason('TARGET_NOT_MATCHED', 'This target is for a different programme')];
  }
  if (target.yearOfPassing !== student.batch) {
    return [
      reason('TARGET_NOT_MATCHED', `This target is for year of passing ${target.yearOfPassing}; your batch is ${student.batch}`),
    ];
  }

  const reasons = [];
  const minimums = [
    ['CGPA_BELOW', 'CGPA', student.cgpa, target.minCgpa],
    ['TENTH_BELOW', '10th percentage', student.tenthPercent, target.minTenth],
    ['TWELFTH_BELOW', '12th percentage', student.twelfthPercent, target.minTwelfth],
  ];
  for (const [code, label, value, minimum] of minimums) {
    if (isSet(minimum) && !(value >= minimum)) {
      reasons.push(reason(code, `${label} ${value} is below the minimum ${minimum}`));
    }
  }

  const backlogLimit = isSet(target.maxActiveBacklogs) ? target.maxActiveBacklogs : policy.maxActiveBacklogsDefault;
  if (!(student.activeBacklogs <= backlogLimit)) {
    reasons.push(reason('BACKLOGS_ABOVE', `${student.activeBacklogs} active backlog(s); the limit is ${backlogLimit}`));
  }
  return reasons;
};

const offerCountsForOneOffer = (offer, policy) => {
  if (offer.type !== 'fulltime' && offer.type !== 'ppo') return false;
  if (offer.status === CANCELLED) return !policy.companyCancelUnblocks;
  if (offer.status === DECLINED) return policy.rejectedOfferStillPlaced === true;
  return true;
};

const isRunningInternship = (offer, now) =>
  offer.type === 'internship' &&
  offer.status !== DECLINED &&
  offer.status !== CANCELLED &&
  (!isSet(offer.endDate) || timeOf(offer.endDate) > now);

// Step 5: one-offer block, dream exception and limit, running internship (D114).
const checkBlocking = (student, drive, policy, now) => {
  const reasons = [];
  let dreamException = false;
  const offers = student.offers || [];
  const isDreamDrive = drive.isDream === true && policy.dreamMode === DREAM_MODE_CPC_FLAG;

  if (policy.onePerOffer === true) {
    const blockingOffers = offers.filter((offer) => offerCountsForOneOffer(offer, policy)).length;
    const dreamOffers = offers.filter((offer) => offer.driveIsDream === true && offer.status !== CANCELLED).length;
    const dreamLimitReached =
      isDreamDrive && typeof policy.maxDreamOffers === 'number' && dreamOffers >= policy.maxDreamOffers;

    if (dreamLimitReached) {
      reasons.push(
        reason('DREAM_OFFER_LIMIT', `You already hold ${dreamOffers} dream offer(s); the limit is ${policy.maxDreamOffers}`)
      );
    } else if (blockingOffers > 0 && isDreamDrive) {
      dreamException = true;
    } else if (blockingOffers > 0) {
      reasons.push(
        reason('ONE_OFFER_BLOCKED', `You hold ${blockingOffers} active full-time offer(s); one student, one offer applies`)
      );
    }
  }

  const internshipBlocks = isDreamDrive ? policy.dreamAllowedDuringInternship === false : policy.internshipBlocksFullTime === true;
  if (internshipBlocks && offers.some((offer) => isRunningInternship(offer, now))) {
    reasons.push(reason('INTERNSHIP_RUNNING', 'An internship is in progress'));
  }

  return { reasons, dreamException };
};

const evaluate = (student, drive, target, policy) => {
  if (!student || typeof student !== 'object') throw new Error('Student is missing');
  if (!drive || typeof drive !== 'object') throw new Error('Drive is missing');
  readPolicy(policy);
  const now = readNow(student);

  const readiness = checkReadiness(student, drive);
  const debarment = checkDebarment(student);
  const verification =
    student.verified === true ? [] : [reason('PROFILE_UNVERIFIED', 'The profile has not been verified yet')];
  const criteria = checkCriteria(student, target, policy);
  const blocking = checkBlocking(student, drive, policy, now);

  const hardFailures = readiness.length + debarment.length + criteria.length + blocking.reasons.length;
  if (hardFailures > 0) {
    return {
      status: STATUS.NOT_ELIGIBLE,
      reasons: [...readiness, ...debarment, ...verification, ...criteria, ...blocking.reasons],
    };
  }

  const reasons = [...verification];
  if (blocking.dreamException) reasons.push(reason('DREAM_EXCEPTION', 'Dream company exception applied'));
  return { status: verification.length > 0 ? STATUS.REQUIRES_REVIEW : STATUS.ELIGIBLE, reasons };
};

module.exports = { evaluate, STATUS };
