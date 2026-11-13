const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Drive = require('../src/models/Drive');
const StudentProfile = require('../src/models/StudentProfile');
const Offer = require('../src/models/Offer');
const Debarment = require('../src/models/Debarment');
const { seedDefaultPolicy, setPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { evaluateForStudents } = require('../src/services/evaluationService');
const { createUser } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildDrive,
  buildStudentProfile,
  buildOffer,
  buildDebarment,
} = require('./helpers/builders');

const NOW = new Date('2026-11-13T09:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

let admin;
let programme;
let otherProgramme;
let session;
let normalDrive;
let dreamDrive;

const codes = (entry) => entry.result.reasons.map((reason) => reason.code);
const resultOf = (results, user) => results.get(String(user._id));

const storedTarget = (prog, overrides = {}) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

const createDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      targets: [storedTarget(programme)],
      ...overrides,
    })
  );

// A student who passes every check unless the overrides say otherwise.
const createStudent = async (profileOverrides = {}) => {
  const user = await createUser({
    role: 'student',
    departmentId: programme.departmentId,
    categoryId: programme.categoryId,
  });
  await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: programme._id,
      departmentId: programme.departmentId,
      categoryId: programme.categoryId,
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.2,
      verified: true,
      declaration: { sessionId: session._id, choice: 'agree', at: NOW },
      ...profileOverrides,
    })
  );
  return user;
};

const giveOffer = (user, overrides = {}) =>
  Offer.create(buildOffer({ studentId: user._id, driveId: oid(), recordedBy: admin._id, ...overrides }));

const changePolicy = (key, value) => setPolicy({ key, value, actor: { id: admin._id }, reason: 'Test change' });

beforeAll(async () => {
  await Promise.all([User.init(), Programme.init(), StudentProfile.init(), Offer.init()]);
});

beforeEach(async () => {
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  const department = await Department.create(buildDepartment());
  const category = await Category.create(buildCategory());
  [programme, otherProgramme] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: department._id, categoryId: category._id, durationSemesters: 4 })),
    Programme.create(buildProgramme({ departmentId: department._id, categoryId: category._id, durationSemesters: 4 })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  admin = await createUser({ role: 'admin' });
  normalDrive = await createDrive({ targets: [storedTarget(otherProgramme), storedTarget(programme)] });
  dreamDrive = await createDrive({ isDream: true });
});

describe('evaluateForStudents (D111, D119)', () => {
  it('gives each student of a mixed set the right status and reasons', async () => {
    const eligible = await createStudent();
    const lowCgpa = await createStudent({ cgpa: 6.5 });
    const unverified = await createStudent({ verified: false });
    const noProfile = await createUser({ role: 'student' });
    const noDeclaration = await createStudent({ declaration: undefined });
    const debarred = await createStudent();
    await Debarment.create(buildDebarment({ studentId: debarred._id, status: 'Confirmed', drivesRemaining: 2 }));
    const proposedOnly = await createStudent();
    await Debarment.create(buildDebarment({ studentId: proposedOnly._id, status: 'Proposed' }));
    const placed = await createStudent();
    await giveOffer(placed);
    const dreamPlaced = await createStudent();
    await giveOffer(dreamPlaced, { driveId: dreamDrive._id });

    const users = [eligible, lowCgpa, unverified, noProfile, noDeclaration, debarred, proposedOnly, placed, dreamPlaced];
    const results = await evaluateForStudents(
      normalDrive.toObject(),
      users.map((user) => user._id),
      NOW
    );

    expect(results.size).toBe(users.length);
    expect(resultOf(results, eligible)).toMatchObject({ result: { status: 'Eligible', reasons: [] }, targetIndex: 1 });
    expect(resultOf(results, eligible).profile.cgpa).toBe(8.2);
    expect(resultOf(results, lowCgpa).result.status).toBe('NotEligible');
    expect(codes(resultOf(results, lowCgpa))).toEqual(['CGPA_BELOW']);
    expect(resultOf(results, unverified).result.status).toBe('RequiresReview');
    expect(codes(resultOf(results, unverified))).toEqual(['PROFILE_UNVERIFIED']);
    expect(resultOf(results, noProfile)).toEqual({
      result: { status: 'NotEligible', reasons: [{ code: 'PROFILE_MISSING', message: 'Create your profile first' }] },
      targetIndex: null,
      profile: null,
    });
    expect(resultOf(results, noDeclaration).result.status).toBe('NotEligible');
    expect(codes(resultOf(results, noDeclaration))).toEqual(['DECLARATION_MISSING']);
    expect(resultOf(results, debarred).result.status).toBe('NotEligible');
    expect(codes(resultOf(results, debarred))).toEqual(['DEBARRED']);
    expect(resultOf(results, proposedOnly).result.status).toBe('Eligible');
    expect(resultOf(results, placed).result.status).toBe('NotEligible');
    expect(codes(resultOf(results, placed))).toEqual(['ONE_OFFER_BLOCKED']);
    // An offer from a dream drive still counts toward one student, one offer on a normal drive.
    expect(codes(resultOf(results, dreamPlaced))).toEqual(['ONE_OFFER_BLOCKED']);
  });

  it('reads isDream of the offer drives: a dream offer counts toward maxDreamOffers on a dream drive', async () => {
    await changePolicy('maxDreamOffers', 1);
    const placed = await createStudent();
    await giveOffer(placed);
    const dreamPlaced = await createStudent();
    await giveOffer(dreamPlaced, { driveId: dreamDrive._id });
    const target = await createDrive({ isDream: true });

    const results = await evaluateForStudents(target.toObject(), [placed._id, dreamPlaced._id], NOW);

    expect(resultOf(results, placed).result.status).toBe('Eligible');
    expect(codes(resultOf(results, placed))).toEqual(['DREAM_EXCEPTION']);
    expect(resultOf(results, dreamPlaced).result.status).toBe('NotEligible');
    expect(codes(resultOf(results, dreamPlaced))).toEqual(['DREAM_OFFER_LIMIT']);
  });

  it('a running internship blocks a normal drive; one that ended before now does not', async () => {
    const running = await createStudent();
    await giveOffer(running, { type: 'internship', endDate: new Date(NOW.getTime() + 30 * DAY) });
    const finished = await createStudent();
    await giveOffer(finished, { type: 'internship', endDate: new Date(NOW.getTime() - DAY) });

    const results = await evaluateForStudents(normalDrive.toObject(), [running._id, finished._id], NOW);

    expect(codes(resultOf(results, running))).toEqual(['INTERNSHIP_RUNNING']);
    expect(resultOf(results, finished).result.status).toBe('Eligible');
  });

  it('a student whose programme and batch match no target gets TARGET_NOT_MATCHED and targetIndex null', async () => {
    const otherBatch = await createStudent({ batch: 2028 });
    const results = await evaluateForStudents(normalDrive.toObject(), [otherBatch._id], NOW);
    expect(resultOf(results, otherBatch).targetIndex).toBeNull();
    expect(codes(resultOf(results, otherBatch))).toEqual(['TARGET_NOT_MATCHED']);
  });

  it('a student with no profile gets PROFILE_MISSING without a target', async () => {
    const user = await createUser({ role: 'student' });
    const results = await evaluateForStudents(normalDrive.toObject(), [String(user._id)], NOW);
    expect(resultOf(results, user).result).toEqual({
      status: 'NotEligible',
      reasons: [{ code: 'PROFILE_MISSING', message: 'Create your profile first' }],
    });
    expect(resultOf(results, user).targetIndex).toBeNull();
  });

  it('an empty list gives an empty map without queries', async () => {
    const spy = jest.spyOn(StudentProfile, 'find');
    try {
      const results = await evaluateForStudents(normalDrive.toObject(), [], NOW);
      expect(results.size).toBe(0);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('makes the same number of queries for 5 students as for 1', async () => {
    const createFullStudent = async () => {
      const user = await createStudent();
      await giveOffer(user, { driveId: dreamDrive._id });
      await Debarment.create(buildDebarment({ studentId: user._id, status: 'Confirmed', drivesRemaining: 1 }));
      return user;
    };
    const one = [await createFullStudent()];
    const five = [];
    for (let i = 0; i < 5; i += 1) five.push(await createFullStudent());
    await evaluateForStudents(normalDrive.toObject(), [one[0]._id], NOW);

    const models = [StudentProfile, Programme, Offer, Drive, Debarment];
    const countQueries = async (users) => {
      const spies = models.map((model) => jest.spyOn(model, 'find'));
      try {
        const results = await evaluateForStudents(
          normalDrive.toObject(),
          users.map((user) => user._id),
          NOW
        );
        expect(results.size).toBe(users.length);
        return spies.map((spy) => spy.mock.calls.length);
      } finally {
        spies.forEach((spy) => spy.mockRestore());
      }
    };

    const forOne = await countQueries(one);
    const forFive = await countQueries(five);
    expect(forOne).toEqual([1, 1, 1, 1, 1]);
    expect(forFive).toEqual(forOne);
  });

  it('applies policy changes: onePerOffer false unblocks, maxActiveBacklogsDefault 1 allows one backlog', async () => {
    const placed = await createStudent();
    await giveOffer(placed);
    const withBacklog = await createStudent({ activeBacklogs: 1 });
    const ids = [placed._id, withBacklog._id];

    const before = await evaluateForStudents(normalDrive.toObject(), ids, NOW);
    expect(codes(resultOf(before, placed))).toEqual(['ONE_OFFER_BLOCKED']);
    expect(codes(resultOf(before, withBacklog))).toEqual(['BACKLOGS_ABOVE']);

    await changePolicy('onePerOffer', false);
    await changePolicy('maxActiveBacklogsDefault', 1);

    const after = await evaluateForStudents(normalDrive.toObject(), ids, NOW);
    expect(resultOf(after, placed).result).toEqual({ status: 'Eligible', reasons: [] });
    expect(resultOf(after, withBacklog).result).toEqual({ status: 'Eligible', reasons: [] });
  });
});
