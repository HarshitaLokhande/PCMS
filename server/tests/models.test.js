const mongoose = require('mongoose');
const models = require('../src/models');
const {
  oid,
  buildUser,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildStudentProfile,
  buildCompany,
  buildDrive,
  buildApplication,
  buildOffer,
  buildDebarment,
  buildCoordinatorAssignment,
  buildQueueEntry,
  buildNotification,
  buildInterviewExperience,
  buildPolicyRule,
} = require('./helpers/builders');

const {
  User,
  Department,
  Category,
  Session,
  Company,
  Programme,
  StudentProfile,
  Application,
  Offer,
  CoordinatorAssignment,
  Drive,
  Debarment,
  QueueEntry,
  Notification,
  InterviewExperience,
  PolicyRule,
} = models;

const DUPLICATE_KEY = 11000;

const expectDuplicateKey = (promise) =>
  expect(promise).rejects.toMatchObject({ code: DUPLICATE_KEY });

const expectInvalid = async (promise, path) => {
  const err = await promise.then(
    () => null,
    (e) => e
  );
  expect(err).toBeInstanceOf(mongoose.Error.ValidationError);
  expect(err.errors).toHaveProperty([path]);
};

beforeAll(async () => {
  await Promise.all(Object.values(models).map((Model) => Model.init()));
});

describe('User', () => {
  it('rejects a duplicate email', async () => {
    await User.create(buildUser({ email: 'asha@college.edu' }));
    await expectDuplicateKey(User.create(buildUser({ email: 'asha@college.edu' })));
  });

  it('rejects a duplicate email that differs only in case', async () => {
    await User.create(buildUser({ email: 'asha@college.edu' }));
    await expectDuplicateKey(User.create(buildUser({ email: 'Asha@College.EDU' })));
  });

  it('stores the email in lowercase', async () => {
    const user = await User.create(buildUser({ email: 'Mixed.Case@College.EDU' }));
    const stored = await User.findById(user._id).lean();
    expect(stored.email).toBe('mixed.case@college.edu');
  });

  it('does not return passwordHash from find()', async () => {
    await User.create(buildUser());
    const [found] = await User.find();
    expect(found.passwordHash).toBeUndefined();
  });

  it('omits passwordHash from toJSON()', async () => {
    const user = await User.create(buildUser());
    expect(user.passwordHash).toBeDefined();
    expect(user.toJSON()).not.toHaveProperty('passwordHash');
  });

  it('rejects an invalid role', async () => {
    await expectInvalid(User.create(buildUser({ role: 'superadmin' })), 'role');
  });
});

describe.each([
  ['Department', Department, buildDepartment],
  ['Category', Category, buildCategory],
  ['Session', Session, buildSession],
  ['Company', Company, buildCompany],
])('%s', (_name, Model, build) => {
  it('rejects a duplicate name', async () => {
    await Model.create(build({ name: 'Same Name' }));
    await expectDuplicateKey(Model.create(build({ name: 'Same Name' })));
  });
});

describe('Programme', () => {
  it('rejects the same name twice in one department', async () => {
    const departmentId = oid();
    await Programme.create(buildProgramme({ name: 'MTech IT', departmentId }));
    await expectDuplicateKey(Programme.create(buildProgramme({ name: 'MTech IT', departmentId })));
  });

  it('allows the same name in another department', async () => {
    await Programme.create(buildProgramme({ name: 'MTech IT', departmentId: oid() }));
    await expect(
      Programme.create(buildProgramme({ name: 'MTech IT', departmentId: oid() }))
    ).resolves.toBeDefined();
  });

  it('defaults placementStartsAfterSemester to durationSemesters - 2', async () => {
    const programme = await Programme.create(buildProgramme({ durationSemesters: 10 }));
    expect(programme.placementStartsAfterSemester).toBe(8);
  });

  it('keeps an explicit placementStartsAfterSemester', async () => {
    const programme = await Programme.create(
      buildProgramme({ durationSemesters: 10, placementStartsAfterSemester: 6 })
    );
    expect(programme.placementStartsAfterSemester).toBe(6);
  });

  it('rejects durationSemesters 0', async () => {
    await expectInvalid(
      Programme.create(buildProgramme({ durationSemesters: 0 })),
      'durationSemesters'
    );
  });
});

describe('StudentProfile', () => {
  it('rejects a duplicate userId', async () => {
    const userId = oid();
    await StudentProfile.create(buildStudentProfile({ userId }));
    await expectDuplicateKey(StudentProfile.create(buildStudentProfile({ userId })));
  });

  it('rejects a duplicate enrollmentNo', async () => {
    await StudentProfile.create(buildStudentProfile({ enrollmentNo: 'ENR-001' }));
    await expectDuplicateKey(StudentProfile.create(buildStudentProfile({ enrollmentNo: 'ENR-001' })));
  });

  it('stores enrollmentNo in uppercase', async () => {
    const profile = await StudentProfile.create(buildStudentProfile({ enrollmentNo: 'enr-abc-01' }));
    const stored = await StudentProfile.findById(profile._id).lean();
    expect(stored.enrollmentNo).toBe('ENR-ABC-01');
  });

  it('finds a profile by lowercase enrollmentNo', async () => {
    const profile = await StudentProfile.create(buildStudentProfile({ enrollmentNo: 'ENR-ABC-02' }));
    const found = await StudentProfile.findOne({ enrollmentNo: 'enr-abc-02' }).lean();
    expect(found).not.toBeNull();
    expect(found._id.toString()).toBe(profile._id.toString());
  });

  it('rejects a duplicate enrollmentNo that differs only in case', async () => {
    await StudentProfile.create(buildStudentProfile({ enrollmentNo: 'ENR-ABC-03' }));
    await expectDuplicateKey(
      StudentProfile.create(buildStudentProfile({ enrollmentNo: 'enr-abc-03' }))
    );
  });

  it('rejects cgpa 11', async () => {
    await expectInvalid(StudentProfile.create(buildStudentProfile({ cgpa: 11 })), 'cgpa');
  });

  it('rejects tenthPercent 101', async () => {
    await expectInvalid(
      StudentProfile.create(buildStudentProfile({ tenthPercent: 101 })),
      'tenthPercent'
    );
  });

  it('defaults verified to false', async () => {
    const profile = await StudentProfile.create(buildStudentProfile());
    expect(profile.verified).toBe(false);
  });

  it.each(['agree', 'do_not_agree'])('accepts declaration.choice %s', async (choice) => {
    const profile = await StudentProfile.create(
      buildStudentProfile({ declaration: { sessionId: oid(), choice, at: new Date() } })
    );
    expect(profile.declaration.choice).toBe(choice);
  });

  it('rejects any other declaration.choice', async () => {
    await expectInvalid(
      StudentProfile.create(
        buildStudentProfile({ declaration: { sessionId: oid(), choice: 'maybe', at: new Date() } })
      ),
      'declaration.choice'
    );
  });
});

describe('Application', () => {
  it('rejects the same studentId and driveId twice', async () => {
    const studentId = oid();
    const driveId = oid();
    await Application.create(buildApplication({ studentId, driveId }));
    await expectDuplicateKey(Application.create(buildApplication({ studentId, driveId })));
  });

  it('defaults status to Applied and review.status to NotRequired', async () => {
    const application = await Application.create(buildApplication());
    expect(application.status).toBe('Applied');
    expect(application.review.status).toBe('NotRequired');
  });
});

describe('Offer', () => {
  it('rejects the same studentId and driveId twice', async () => {
    const studentId = oid();
    const driveId = oid();
    await Offer.create(buildOffer({ studentId, driveId }));
    await expectDuplicateKey(Offer.create(buildOffer({ studentId, driveId })));
  });

  it('defaults status to Selected and isFinal to false', async () => {
    const offer = await Offer.create(buildOffer());
    expect(offer.status).toBe('Selected');
    expect(offer.isFinal).toBe(false);
  });
});

describe('CoordinatorAssignment', () => {
  it('rejects the same userId and driveId twice', async () => {
    const userId = oid();
    const driveId = oid();
    await CoordinatorAssignment.create(buildCoordinatorAssignment({ userId, driveId }));
    await expectDuplicateKey(
      CoordinatorAssignment.create(buildCoordinatorAssignment({ userId, driveId }))
    );
  });
});

describe('Drive', () => {
  it('defaults status Draft, isDream false and criteriaLocked false', async () => {
    const drive = await Drive.create(buildDrive());
    expect(drive.status).toBe('Draft');
    expect(drive.isDream).toBe(false);
    expect(drive.criteriaLocked).toBe(false);
  });

  it('rejects an invalid status', async () => {
    await expectInvalid(Drive.create(buildDrive({ status: 'Published' })), 'status');
  });

  it('rejects level department without ownerDepartmentId', async () => {
    await expectInvalid(Drive.create(buildDrive({ level: 'department' })), 'ownerDepartmentId');
  });

  it('accepts level university without ownerDepartmentId', async () => {
    const drive = await Drive.create(buildDrive({ level: 'university' }));
    expect(drive.ownerDepartmentId).toBeUndefined();
  });
});

describe('Debarment', () => {
  it('defaults status to Proposed', async () => {
    const debarment = await Debarment.create(buildDebarment());
    expect(debarment.status).toBe('Proposed');
  });

  it('leaves drivesRemaining undefined by default', async () => {
    const debarment = await Debarment.create(buildDebarment());
    expect(debarment.drivesRemaining).toBeUndefined();
    const stored = await Debarment.findById(debarment._id).lean();
    expect(stored).not.toHaveProperty('drivesRemaining');
  });
});

describe('other defaults', () => {
  it('QueueEntry status defaults to NotArrived', async () => {
    const entry = await QueueEntry.create(buildQueueEntry());
    expect(entry.status).toBe('NotArrived');
  });

  it('Notification read defaults to false', async () => {
    const notification = await Notification.create(buildNotification());
    expect(notification.read).toBe(false);
  });

  it('InterviewExperience defaults to Pending and anonymous true', async () => {
    const experience = await InterviewExperience.create(buildInterviewExperience());
    expect(experience.moderationStatus).toBe('Pending');
    expect(experience.anonymous).toBe(true);
  });
});

describe('PolicyRule', () => {
  it.each([
    ['null', null],
    ['false', false],
    ['0', 0],
  ])('accepts value %s', async (_label, value) => {
    const rule = await PolicyRule.create(buildPolicyRule({ value }));
    const stored = await PolicyRule.findById(rule._id).lean();
    expect(stored.value).toBe(value);
  });

  it('rejects a missing value', async () => {
    const data = buildPolicyRule();
    delete data.value;
    await expectInvalid(PolicyRule.create(data), 'value');
  });

  it('rejects a duplicate key', async () => {
    await PolicyRule.create(buildPolicyRule({ key: 'onePerOffer' }));
    await expectDuplicateKey(PolicyRule.create(buildPolicyRule({ key: 'onePerOffer' })));
  });
});

describe('Session eligibleBatches', () => {
  it('rejects an empty eligibleBatches', async () => {
    await expectInvalid(Session.create(buildSession({ eligibleBatches: [] })), 'eligibleBatches');
  });

  it('accepts [2027]', async () => {
    const session = await Session.create(buildSession({ eligibleBatches: [2027] }));
    expect(session.toObject().eligibleBatches).toEqual([2027]);
  });
});
