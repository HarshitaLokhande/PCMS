const fs = require('fs');
const path = require('path');
const { evaluate } = require('../src/services/rulesEngine');

const NOW = new Date('2026-11-12T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const PROGRAMME_ID = '64b7f0c2a1b2c3d4e5f60001';
const OTHER_PROGRAMME_ID = '64b7f0c2a1b2c3d4e5f60002';
const SESSION_ID = '64b7f0c2a1b2c3d4e5f6aaaa';
const OTHER_SESSION_ID = '64b7f0c2a1b2c3d4e5f6bbbb';

// data_model.md section 5 defaults.
const basePolicy = () => ({
  onePerOffer: true,
  blockTrigger: 'selection',
  dreamMode: 'cpcFlag',
  maxDreamOffers: null,
  rejectedOfferStillPlaced: true,
  companyCancelUnblocks: true,
  internshipBlocksFullTime: true,
  dreamAllowedDuringInternship: true,
  offerChoiceDeadlineDays: 3,
  multiOfferFallback: 'earliestJoiningDate',
  debarDrivesDefault: 3,
  autoProposeDebarment: true,
  registrationWindowDays: 2,
  criteriaLockAfterPublish: true,
  registrationReopen: 'never',
  maxActiveBacklogsDefault: 0,
});

const baseStudent = () => ({
  userId: '64b7f0c2a1b2c3d4e5f6cccc',
  programmeId: PROGRAMME_ID,
  batch: 2027,
  completedSemesters: 8,
  placementStartsAfterSemester: 8,
  cgpa: 8.2,
  tenthPercent: 85,
  twelfthPercent: 80,
  activeBacklogs: 0,
  verified: true,
  declaration: { choice: 'agree', sessionId: SESSION_ID },
  offers: [],
  debarments: [],
  now: NOW,
});

const baseDrive = () => ({ sessionId: SESSION_ID, isDream: false });

const baseTarget = () => ({
  programmeId: PROGRAMME_ID,
  yearOfPassing: 2027,
  minCgpa: 7,
  minTenth: 60,
  minTwelfth: 60,
  maxActiveBacklogs: 0,
});

const offer = (changes = {}) => ({
  type: 'fulltime',
  status: 'Selected',
  startDate: null,
  endDate: null,
  driveIsDream: false,
  ...changes,
});

const internship = (changes = {}) =>
  offer({ type: 'internship', startDate: new Date(NOW.getTime() - 30 * DAY), endDate: new Date(NOW.getTime() + 30 * DAY), ...changes });

const build = ({ student = {}, drive = {}, target = {}, policy = {} } = {}) => ({
  student: { ...baseStudent(), ...student },
  drive: { ...baseDrive(), ...drive },
  target: target === null ? null : { ...baseTarget(), ...target },
  policy: { ...basePolicy(), ...policy },
});

const run = (changes) => {
  const { student, drive, target, policy } = build(changes);
  return evaluate(student, drive, target, policy);
};

const codes = (result) => result.reasons.map((r) => r.code);

const expectResult = (result, status, expectedCodes) => {
  expect(result.status).toBe(status);
  expect(codes(result)).toEqual(expectedCodes);
};

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
};

describe('evaluate(): baseline', () => {
  it('gives Eligible with no reasons when every check passes', () => {
    expect(run()).toEqual({ status: 'Eligible', reasons: [] });
  });

  it('returns reasons as { code, message } objects with non-empty messages', () => {
    const result = run({ student: { cgpa: 6.5 } });
    expect(result.reasons).toEqual([{ code: 'CGPA_BELOW', message: expect.any(String) }]);
    expect(result.reasons[0].message).toContain('6.5');
    expect(result.reasons[0].message).toContain('7');
  });
});

describe('evaluate(): testing roadmap Day 5 items 1 to 9', () => {
  it('1. declaration do_not_agree gives NotEligible', () => {
    expectResult(run({ student: { declaration: { choice: 'do_not_agree', sessionId: SESSION_ID } } }), 'NotEligible', [
      'DECLARATION_NOT_AGREED',
    ]);
  });

  it('2. completed semesters below the start semester gives NotEligible', () => {
    expectResult(run({ student: { completedSemesters: 7 } }), 'NotEligible', ['SEMESTERS_INCOMPLETE']);
  });

  it('3. an active debarment gives NotEligible', () => {
    expectResult(run({ student: { debarments: [{ status: 'Confirmed', drivesRemaining: 2 }] } }), 'NotEligible', ['DEBARRED']);
  });

  it('4. an unverified profile gives RequiresReview', () => {
    expectResult(run({ student: { verified: false } }), 'RequiresReview', ['PROFILE_UNVERIFIED']);
  });

  it('5. a failed company criterion gives NotEligible with the reason', () => {
    expectResult(run({ student: { tenthPercent: 55 } }), 'NotEligible', ['TENTH_BELOW']);
  });

  it('6. an active non-cancelled offer blocks a normal drive', () => {
    expectResult(run({ student: { offers: [offer()] } }), 'NotEligible', ['ONE_OFFER_BLOCKED']);
  });

  it('7. a placed student on a dream drive gives Eligible with the dream exception', () => {
    const result = run({ student: { offers: [offer()] }, drive: { isDream: true } });
    expect(result).toEqual({
      status: 'Eligible',
      reasons: [{ code: 'DREAM_EXCEPTION', message: 'Dream company exception applied' }],
    });
  });

  it('8. a running internship blocks a normal drive', () => {
    expectResult(run({ student: { offers: [internship()] } }), 'NotEligible', ['INTERNSHIP_RUNNING']);
  });

  it('9. an offer cancelled by the company leaves the student unblocked', () => {
    expectResult(run({ student: { offers: [offer({ status: 'CancelledByCompany' })] } }), 'Eligible', []);
  });
});

describe('evaluate(): step 1, semesters and declaration', () => {
  it('declaration missing gives DECLARATION_MISSING', () => {
    expectResult(run({ student: { declaration: null } }), 'NotEligible', ['DECLARATION_MISSING']);
  });

  it('declaration not agreed gives DECLARATION_NOT_AGREED', () => {
    expectResult(run({ student: { declaration: { choice: 'do_not_agree', sessionId: SESSION_ID } } }), 'NotEligible', [
      'DECLARATION_NOT_AGREED',
    ]);
  });

  it('declaration agreed for another session gives DECLARATION_OTHER_SESSION (D113)', () => {
    expectResult(run({ student: { declaration: { choice: 'agree', sessionId: OTHER_SESSION_ID } } }), 'NotEligible', [
      'DECLARATION_OTHER_SESSION',
    ]);
  });

  it.each([
    ['2-year programme', 2],
    ['5-year programme', 8],
  ])('%s: exactly at the limit passes, one below fails', (_label, limit) => {
    expectResult(run({ student: { placementStartsAfterSemester: limit, completedSemesters: limit } }), 'Eligible', []);
    const below = run({ student: { placementStartsAfterSemester: limit, completedSemesters: limit - 1 } });
    expectResult(below, 'NotEligible', ['SEMESTERS_INCOMPLETE']);
    expect(below.reasons[0].message).toContain(String(limit - 1));
    expect(below.reasons[0].message).toContain(String(limit));
  });
});

describe('evaluate(): step 2, debarment', () => {
  it('a Confirmed debarment with 2 drives remaining blocks', () => {
    const result = run({ student: { debarments: [{ status: 'Confirmed', drivesRemaining: 2 }] } });
    expectResult(result, 'NotEligible', ['DEBARRED']);
    expect(result.reasons[0].message).toContain('2');
  });

  it.each([
    ['Proposed', 3],
    ['Waived', 3],
    ['Expired', 3],
    ['Confirmed', 0],
  ])('a %s debarment with %i drives remaining does not block', (status, drivesRemaining) => {
    expectResult(run({ student: { debarments: [{ status, drivesRemaining }] } }), 'Eligible', []);
  });
});

describe('evaluate(): step 3, verification (D112)', () => {
  it('unverified alone gives RequiresReview', () => {
    expectResult(run({ student: { verified: false } }), 'RequiresReview', ['PROFILE_UNVERIFIED']);
  });

  it('unverified with a failing CGPA gives NotEligible with both reasons', () => {
    expectResult(run({ student: { verified: false, cgpa: 6 } }), 'NotEligible', ['PROFILE_UNVERIFIED', 'CGPA_BELOW']);
  });
});

describe('evaluate(): step 4, company criteria (D115)', () => {
  it.each([
    ['cgpa', 'minCgpa', 7, 6.99, 'CGPA_BELOW'],
    ['tenthPercent', 'minTenth', 60, 59.99, 'TENTH_BELOW'],
    ['twelfthPercent', 'minTwelfth', 65, 64.9, 'TWELFTH_BELOW'],
  ])('%s at the minimum passes and just below fails', (field, targetField, minimum, justBelow, code) => {
    expectResult(run({ student: { [field]: minimum }, target: { [targetField]: minimum } }), 'Eligible', []);
    expectResult(run({ student: { [field]: justBelow }, target: { [targetField]: minimum } }), 'NotEligible', [code]);
  });

  it('backlogs at the target limit pass and one more fails', () => {
    expectResult(run({ student: { activeBacklogs: 2 }, target: { maxActiveBacklogs: 2 } }), 'Eligible', []);
    const above = run({ student: { activeBacklogs: 3 }, target: { maxActiveBacklogs: 2 } });
    expectResult(above, 'NotEligible', ['BACKLOGS_ABOVE']);
    expect(above.reasons[0].message).toContain('3');
    expect(above.reasons[0].message).toContain('2');
  });

  it('skips unset minimums', () => {
    const result = run({
      student: { cgpa: 4, tenthPercent: 35, twelfthPercent: 35 },
      target: { minCgpa: null, minTenth: undefined, minTwelfth: null },
    });
    expectResult(result, 'Eligible', []);
  });

  it('uses the maxActiveBacklogsDefault setting when the target has no limit', () => {
    const noLimit = { maxActiveBacklogs: undefined };
    expectResult(run({ student: { activeBacklogs: 1 }, target: noLimit }), 'NotEligible', ['BACKLOGS_ABOVE']);
    expectResult(
      run({ student: { activeBacklogs: 2 }, target: { maxActiveBacklogs: null }, policy: { maxActiveBacklogsDefault: 2 } }),
      'Eligible',
      []
    );
    expectResult(
      run({ student: { activeBacklogs: 3 }, target: noLimit, policy: { maxActiveBacklogsDefault: 2 } }),
      'NotEligible',
      ['BACKLOGS_ABOVE']
    );
  });

  it('lets the target backlog limit override the default', () => {
    expectResult(
      run({ student: { activeBacklogs: 3 }, target: { maxActiveBacklogs: 3 }, policy: { maxActiveBacklogsDefault: 0 } }),
      'Eligible',
      []
    );
    expectResult(
      run({ student: { activeBacklogs: 1 }, target: { maxActiveBacklogs: 0 }, policy: { maxActiveBacklogsDefault: 5 } }),
      'NotEligible',
      ['BACKLOGS_ABOVE']
    );
  });

  it('a different programme gives only TARGET_NOT_MATCHED and skips the other criteria', () => {
    expectResult(run({ student: { cgpa: 5 }, target: { programmeId: OTHER_PROGRAMME_ID } }), 'NotEligible', [
      'TARGET_NOT_MATCHED',
    ]);
  });

  it('a different year of passing gives TARGET_NOT_MATCHED', () => {
    const result = run({ target: { yearOfPassing: 2028 } });
    expectResult(result, 'NotEligible', ['TARGET_NOT_MATCHED']);
    expect(result.reasons[0].message).toContain('2028');
    expect(result.reasons[0].message).toContain('2027');
  });

  it('a null target gives TARGET_NOT_MATCHED', () => {
    expectResult(run({ target: null }), 'NotEligible', ['TARGET_NOT_MATCHED']);
  });

  it('compares ids as lower-case strings', () => {
    const result = run({
      student: { declaration: { choice: 'agree', sessionId: SESSION_ID.toUpperCase() } },
      target: { programmeId: PROGRAMME_ID.toUpperCase() },
    });
    expectResult(result, 'Eligible', []);
    const objectId = { toString: () => PROGRAMME_ID };
    expectResult(run({ target: { programmeId: objectId } }), 'Eligible', []);
  });
});

describe('evaluate(): several failures', () => {
  it('lists every reason in step order', () => {
    const result = run({
      student: {
        completedSemesters: 6,
        declaration: null,
        debarments: [{ status: 'Confirmed', drivesRemaining: 1 }],
        verified: false,
        cgpa: 6,
        twelfthPercent: 50,
        activeBacklogs: 2,
        offers: [offer(), internship()],
      },
    });
    expectResult(result, 'NotEligible', [
      'SEMESTERS_INCOMPLETE',
      'DECLARATION_MISSING',
      'DEBARRED',
      'PROFILE_UNVERIFIED',
      'CGPA_BELOW',
      'TWELFTH_BELOW',
      'BACKLOGS_ABOVE',
      'ONE_OFFER_BLOCKED',
      'INTERNSHIP_RUNNING',
    ]);
  });
});

describe('evaluate(): step 5, one-offer block (D114)', () => {
  it('a fulltime offer in Selected blocks', () => {
    expectResult(run({ student: { offers: [offer({ status: 'Selected' })] } }), 'NotEligible', ['ONE_OFFER_BLOCKED']);
  });

  it('a ppo offer blocks', () => {
    expectResult(run({ student: { offers: [offer({ type: 'ppo', status: 'Accepted' })] } }), 'NotEligible', [
      'ONE_OFFER_BLOCKED',
    ]);
  });

  it('a Declined offer blocks while rejectedOfferStillPlaced is true, not when false', () => {
    const offers = [offer({ status: 'Declined' })];
    expectResult(run({ student: { offers } }), 'NotEligible', ['ONE_OFFER_BLOCKED']);
    expectResult(run({ student: { offers }, policy: { rejectedOfferStillPlaced: false } }), 'Eligible', []);
  });

  it('a CancelledByCompany offer does not block while companyCancelUnblocks is true, and does when false', () => {
    const offers = [offer({ status: 'CancelledByCompany' })];
    expectResult(run({ student: { offers } }), 'Eligible', []);
    expectResult(run({ student: { offers }, policy: { companyCancelUnblocks: false } }), 'NotEligible', ['ONE_OFFER_BLOCKED']);
  });

  it('an internship-only offer does not trigger the one-offer block', () => {
    const result = run({ student: { offers: [internship()] }, policy: { internshipBlocksFullTime: false } });
    expectResult(result, 'Eligible', []);
  });

  it('onePerOffer false never blocks', () => {
    const offers = [offer(), offer({ type: 'ppo' }), offer({ status: 'Declined' })];
    expectResult(run({ student: { offers }, policy: { onePerOffer: false } }), 'Eligible', []);
  });
});

describe('evaluate(): dream drives (D114, ENG-4, ENG-6)', () => {
  it('a dream drive is exempt from the one-offer block and gives Eligible with DREAM_EXCEPTION', () => {
    expectResult(run({ student: { offers: [offer()] }, drive: { isDream: true } }), 'Eligible', ['DREAM_EXCEPTION']);
  });

  it('adds DREAM_EXCEPTION to a RequiresReview result', () => {
    expectResult(run({ student: { offers: [offer()], verified: false }, drive: { isDream: true } }), 'RequiresReview', [
      'PROFILE_UNVERIFIED',
      'DREAM_EXCEPTION',
    ]);
  });

  it('adds no DREAM_EXCEPTION when no block would have applied', () => {
    expectResult(run({ drive: { isDream: true } }), 'Eligible', []);
  });

  it('maxDreamOffers 1 with one non-cancelled dream offer blocks a dream drive', () => {
    const result = run({
      student: { offers: [offer({ driveIsDream: true })] },
      drive: { isDream: true },
      policy: { maxDreamOffers: 1 },
    });
    expectResult(result, 'NotEligible', ['DREAM_OFFER_LIMIT']);
    expect(result.reasons[0].message).toContain('1');
  });

  it('a cancelled dream offer does not count toward maxDreamOffers', () => {
    const result = run({
      student: { offers: [offer({ driveIsDream: true, status: 'CancelledByCompany' })] },
      drive: { isDream: true },
      policy: { maxDreamOffers: 1 },
    });
    expectResult(result, 'Eligible', []);
  });

  it('maxDreamOffers null is unlimited', () => {
    const result = run({
      student: { offers: [offer({ driveIsDream: true }), offer({ driveIsDream: true, type: 'ppo' })] },
      drive: { isDream: true },
      policy: { maxDreamOffers: null },
    });
    expectResult(result, 'Eligible', ['DREAM_EXCEPTION']);
  });

  it('never overrides a failed company criterion (ENG-4)', () => {
    const result = run({ student: { offers: [offer()], cgpa: 6 }, drive: { isDream: true } });
    expectResult(result, 'NotEligible', ['CGPA_BELOW']);
  });
});

describe('evaluate(): running internship (D114)', () => {
  it('blocks a normal drive', () => {
    expectResult(run({ student: { offers: [internship()] } }), 'NotEligible', ['INTERNSHIP_RUNNING']);
  });

  it('does not block a dream drive', () => {
    expectResult(run({ student: { offers: [internship()] }, drive: { isDream: true } }), 'Eligible', []);
  });

  it('blocks a dream drive when dreamAllowedDuringInternship is false', () => {
    const result = run({
      student: { offers: [internship()] },
      drive: { isDream: true },
      policy: { dreamAllowedDuringInternship: false },
    });
    expectResult(result, 'NotEligible', ['INTERNSHIP_RUNNING']);
  });

  it('does not block a normal drive when internshipBlocksFullTime is false', () => {
    expectResult(run({ student: { offers: [internship()] }, policy: { internshipBlocksFullTime: false } }), 'Eligible', []);
  });

  it('blocks while the internship has no end date', () => {
    expectResult(run({ student: { offers: [internship({ endDate: null })] } }), 'NotEligible', ['INTERNSHIP_RUNNING']);
  });

  it('does not block once the end date is before now, or exactly now', () => {
    const ended = internship({ endDate: new Date(NOW.getTime() - DAY) });
    expectResult(run({ student: { offers: [ended] } }), 'Eligible', []);
    expectResult(run({ student: { offers: [internship({ endDate: new Date(NOW.getTime()) })] } }), 'Eligible', []);
  });

  it.each(['Declined', 'CancelledByCompany'])('does not block when the internship is %s', (status) => {
    expectResult(run({ student: { offers: [internship({ status })] } }), 'Eligible', []);
  });
});

describe('evaluate(): inputs and policy', () => {
  it.each([
    'onePerOffer',
    'rejectedOfferStillPlaced',
    'companyCancelUnblocks',
    'internshipBlocksFullTime',
    'dreamAllowedDuringInternship',
    'dreamMode',
    'maxDreamOffers',
    'maxActiveBacklogsDefault',
  ])('throws an Error naming the missing setting %s', (key) => {
    const { student, drive, target, policy } = build();
    delete policy[key];
    expect(() => evaluate(student, drive, target, policy)).toThrow(new RegExp(key));
  });

  it('accepts maxDreamOffers null but not another setting set to null', () => {
    expect(() => run({ policy: { maxDreamOffers: null } })).not.toThrow();
    expect(() => run({ policy: { onePerOffer: null } })).toThrow(/onePerOffer/);
  });

  it('throws when the policy argument is missing', () => {
    const { student, drive, target } = build();
    expect(() => evaluate(student, drive, target, undefined)).toThrow(Error);
  });

  it('throws when student.now is missing or invalid', () => {
    expect(() => run({ student: { now: undefined } })).toThrow(/now/);
    expect(() => run({ student: { now: 'not a date' } })).toThrow(/now/);
  });

  it('does not mutate its inputs and gives equal results for the same input', () => {
    const input = build({
      student: {
        verified: false,
        offers: [offer(), internship(), offer({ driveIsDream: true, status: 'CancelledByCompany' })],
        debarments: [{ status: 'Proposed', drivesRemaining: 3 }],
      },
      drive: { isDream: true },
    });
    const before = JSON.stringify(input);
    deepFreeze(input);

    const first = evaluate(input.student, input.drive, input.target, input.policy);
    const second = evaluate(input.student, input.drive, input.target, input.policy);

    expect(JSON.stringify(input)).toBe(before);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });
});

describe('rulesEngine.js source', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'rulesEngine.js'), 'utf8');

  it('does not use mongoose, models or the clock', () => {
    expect(source).not.toMatch(/mongoose/);
    expect(source).not.toContain("require('../models");
    expect(source).not.toContain('Date.now');
    expect(source).not.toMatch(/new Date\(\s*\)/);
  });
});
