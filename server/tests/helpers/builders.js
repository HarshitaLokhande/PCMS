const mongoose = require('mongoose');

let seq = 0;
const next = () => {
  seq += 1;
  return seq;
};

const oid = () => new mongoose.Types.ObjectId();

const buildUser = (overrides = {}) => ({
  name: `User ${next()}`,
  email: `user${seq}@college.edu`,
  passwordHash: 'not-a-real-bcrypt-hash',
  role: 'student',
  ...overrides,
});

const buildDepartment = (overrides = {}) => ({
  name: `Department ${next()}`,
  ...overrides,
});

const buildCategory = (overrides = {}) => ({
  name: `Category ${next()}`,
  ...overrides,
});

const buildProgramme = (overrides = {}) => ({
  name: `Programme ${next()}`,
  departmentId: oid(),
  categoryId: oid(),
  durationSemesters: 4,
  ...overrides,
});

const buildSession = (overrides = {}) => ({
  name: `Session ${next()}`,
  eligibleBatches: [2027],
  startDate: new Date('2026-07-01T00:00:00Z'),
  endDate: new Date('2027-06-30T00:00:00Z'),
  ...overrides,
});

const buildStudentProfile = (overrides = {}) => ({
  userId: oid(),
  enrollmentNo: `ENR${next()}`,
  programmeId: oid(),
  categoryId: oid(),
  departmentId: oid(),
  batch: 2027,
  completedSemesters: 2,
  cgpa: 8.2,
  tenthPercent: 90,
  twelfthPercent: 85,
  ...overrides,
});

const buildCompany = (overrides = {}) => ({
  name: `Company ${next()}`,
  ...overrides,
});

const buildTarget = (overrides = {}) => ({
  departmentId: oid(),
  programmeId: oid(),
  categoryId: oid(),
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

const buildDrive = (overrides = {}) => ({
  companyId: oid(),
  sessionId: oid(),
  level: 'university',
  createdBy: oid(),
  dates: {
    registrationOpensAt: new Date('2026-11-10T03:30:00Z'),
    registrationClosesAt: new Date('2026-11-12T03:30:00Z'),
    driveDate: new Date('2026-11-20T03:30:00Z'),
  },
  targets: [buildTarget()],
  ...overrides,
});

const buildApplication = (overrides = {}) => ({
  studentId: oid(),
  driveId: oid(),
  targetIndex: 0,
  eligibilityResult: { status: 'Eligible', reasons: [] },
  profileSnapshot: { batch: 2027, cgpa: 8.2, verified: true },
  ...overrides,
});

const buildOffer = (overrides = {}) => ({
  studentId: oid(),
  driveId: oid(),
  applicationId: oid(),
  type: 'fulltime',
  recordedBy: oid(),
  ...overrides,
});

const buildDebarment = (overrides = {}) => ({
  studentId: oid(),
  reason: 'no_show',
  ...overrides,
});

const buildCoordinatorAssignment = (overrides = {}) => ({
  userId: oid(),
  driveId: oid(),
  functions: ['registration_verification'],
  assignedBy: oid(),
  ...overrides,
});

const buildPanel = (overrides = {}) => ({
  roundId: oid(),
  driveId: oid(),
  name: `Panel ${next()}`,
  room: `Room ${seq}`,
  volunteerIds: [],
  createdBy: oid(),
  ...overrides,
});

const buildQueueEntry = (overrides = {}) => ({
  studentId: oid(),
  panelId: oid(),
  roundId: oid(),
  driveId: oid(),
  position: 0,
  ...overrides,
});

const buildNotification = (overrides = {}) => ({
  userId: oid(),
  type: 'drive_new',
  message: 'A new drive is open',
  ...overrides,
});

const buildInterviewExperience = (overrides = {}) => ({
  authorId: oid(),
  company: 'Acme',
  role: 'Software Engineer',
  year: 2026,
  ...overrides,
});

const buildPolicyRule = (overrides = {}) => ({
  key: `policyKey${next()}`,
  value: true,
  ...overrides,
});

module.exports = {
  oid,
  buildUser,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildStudentProfile,
  buildCompany,
  buildTarget,
  buildDrive,
  buildApplication,
  buildOffer,
  buildDebarment,
  buildCoordinatorAssignment,
  buildPanel,
  buildQueueEntry,
  buildNotification,
  buildInterviewExperience,
  buildPolicyRule,
};
