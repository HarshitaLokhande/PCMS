const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const StudentProfile = require('../src/models/StudentProfile');
const {
  loadScopedAssignments,
  scopeCovers,
  canViewStudent,
  canVerifyStudent,
  studentFilterFor,
} = require('../src/services/studentScopeService');
const { createUser } = require('./helpers/auth');
const { oid, buildStudentProfile, buildCoordinatorAssignment } = require('./helpers/builders');

// Same shape authenticate puts on req.user: string ids, null when missing.
const asReqUser = (doc) => ({
  id: String(doc._id),
  role: doc.role,
  departmentId: doc.departmentId ? String(doc.departmentId) : null,
  categoryId: doc.categoryId ? String(doc.categoryId) : null,
});

const staff = async (overrides) => asReqUser(await createUser(overrides));

const assign = (user, overrides = {}) =>
  CoordinatorAssignment.create(buildCoordinatorAssignment({ userId: user.id, ...overrides }));

const listIds = async (filter) => {
  const found = await StudentProfile.find(filter).lean();
  return found.map((p) => String(p._id)).sort();
};
const idsOf = (...profiles) => profiles.map((p) => String(p._id)).sort();

describe('studentScopeService', () => {
  const deptA = oid();
  const deptB = oid();
  const catX = oid();
  const catY = oid();
  const progA1 = oid();
  const progA2 = oid();

  let profileAX1;
  let profileAY2;
  let profileBX;

  beforeEach(async () => {
    profileAX1 = (
      await StudentProfile.create(
        buildStudentProfile({ departmentId: deptA, categoryId: catX, programmeId: progA1 })
      )
    ).toObject();
    profileAY2 = (
      await StudentProfile.create(
        buildStudentProfile({ departmentId: deptA, categoryId: catY, programmeId: progA2 })
      )
    ).toObject();
    profileBX = (
      await StudentProfile.create(buildStudentProfile({ departmentId: deptB, categoryId: catX }))
    ).toObject();
  });

  describe('scopeCovers', () => {
    it('matches on every non-empty part, comparing ids as strings', () => {
      const scope = { departmentId: String(deptA), categoryId: catX, programmeIds: [String(progA1)] };
      expect(scopeCovers(scope, profileAX1)).toBe(true);
      expect(scopeCovers(scope, profileAY2)).toBe(false);
      expect(scopeCovers({ categoryId: catX, programmeIds: [] }, profileBX)).toBe(true);
    });

    it('covers nobody for a missing scope or a scope whose parts are all empty', () => {
      expect(scopeCovers(undefined, profileAX1)).toBe(false);
      expect(scopeCovers(null, profileAX1)).toBe(false);
      expect(scopeCovers({}, profileAX1)).toBe(false);
      expect(scopeCovers({ departmentId: null, categoryId: '', programmeIds: [] }, profileAX1)).toBe(
        false
      );
    });
  });

  describe('admin', () => {
    it('sees and verifies every student, and gets the {} filter', async () => {
      const admin = await staff({ role: 'admin' });

      expect(await canViewStudent(admin, profileAX1)).toBe(true);
      expect(await canViewStudent(admin, profileBX)).toBe(true);
      expect(await canVerifyStudent(admin, profileBX)).toBe(true);
      expect(await studentFilterFor(admin)).toEqual({});
      expect(await loadScopedAssignments(admin)).toEqual([]);
    });
  });

  describe('po', () => {
    it('with no category sees every student of their own department', async () => {
      const po = await staff({ role: 'po', departmentId: deptA });

      expect(await canViewStudent(po, profileAX1)).toBe(true);
      expect(await canViewStudent(po, profileAY2)).toBe(true);
      expect(await canVerifyStudent(po, profileAY2)).toBe(true);
      expect(await canViewStudent(po, profileBX)).toBe(false);

      const filter = await studentFilterFor(po);
      expect(filter).toEqual({ departmentId: deptA });
      expect(await listIds(filter)).toEqual(idsOf(profileAX1, profileAY2));
    });

    it('with a category sees only the matching category in their department', async () => {
      const po = await staff({ role: 'po', departmentId: deptA, categoryId: catX });

      expect(await canViewStudent(po, profileAX1)).toBe(true);
      expect(await canVerifyStudent(po, profileAX1)).toBe(true);
      expect(await canViewStudent(po, profileAY2)).toBe(false);
      expect(await canVerifyStudent(po, profileAY2)).toBe(false);

      const filter = await studentFilterFor(po);
      expect(filter).toEqual({ departmentId: deptA, categoryId: catX });
      expect(await listIds(filter)).toEqual(idsOf(profileAX1));
    });

    it('of another department sees none of these students', async () => {
      const po = await staff({ role: 'po', departmentId: oid() });

      expect(await canViewStudent(po, profileAX1)).toBe(false);
      expect(await canVerifyStudent(po, profileBX)).toBe(false);
      expect(await listIds(await studentFilterFor(po))).toEqual([]);
    });

    it('with no department sees nobody and gets a null filter', async () => {
      const po = await staff({ role: 'po' });

      expect(await canViewStudent(po, profileAX1)).toBe(false);
      expect(await canVerifyStudent(po, profileAX1)).toBe(false);
      expect(await studentFilterFor(po)).toBeNull();
    });
  });

  describe('coordinator', () => {
    let coordinator;

    beforeEach(async () => {
      coordinator = await staff({ role: 'coordinator' });
    });

    it('with a department scope sees students of that department', async () => {
      await assign(coordinator, { scope: { departmentId: deptA } });

      expect(await canViewStudent(coordinator, profileAX1)).toBe(true);
      expect(await canViewStudent(coordinator, profileAY2)).toBe(true);
      expect(await canViewStudent(coordinator, profileBX)).toBe(false);
    });

    it('with a programmeIds scope sees included programmes and not excluded ones', async () => {
      await assign(coordinator, { scope: { programmeIds: [progA1] } });

      expect(await canViewStudent(coordinator, profileAX1)).toBe(true);
      expect(await canViewStudent(coordinator, profileAY2)).toBe(false);
    });

    it('with a scope whose parts are all empty covers nobody', async () => {
      await assign(coordinator, { scope: { programmeIds: [] } });

      expect(await canViewStudent(coordinator, profileAX1)).toBe(false);
      expect(await canVerifyStudent(coordinator, profileAX1)).toBe(false);
      expect(await studentFilterFor(coordinator)).toBeNull();
    });

    it('with an assignment that has no scope covers nobody', async () => {
      await assign(coordinator);

      expect(await loadScopedAssignments(coordinator)).toEqual([]);
      expect(await canViewStudent(coordinator, profileAX1)).toBe(false);
      expect(await studentFilterFor(coordinator)).toBeNull();
    });

    it('with an inactive assignment covers nobody', async () => {
      await assign(coordinator, { scope: { departmentId: deptA }, active: false });

      expect(await loadScopedAssignments(coordinator)).toEqual([]);
      expect(await canViewStudent(coordinator, profileAX1)).toBe(false);
      expect(await canVerifyStudent(coordinator, profileAX1)).toBe(false);
      expect(await studentFilterFor(coordinator)).toBeNull();
    });

    it('verifies only through an assignment with registration_verification', async () => {
      await assign(coordinator, { functions: ['assessment'], scope: { departmentId: deptA } });

      expect(await canViewStudent(coordinator, profileAX1)).toBe(true);
      expect(await canVerifyStudent(coordinator, profileAX1)).toBe(false);

      await assign(coordinator, {
        functions: ['registration_verification'],
        scope: { departmentId: deptA, categoryId: catX },
      });

      expect(await canVerifyStudent(coordinator, profileAX1)).toBe(true);
      expect(await canVerifyStudent(coordinator, profileAY2)).toBe(false);
    });

    it('gets an $or filter with one entry per usable scope', async () => {
      await assign(coordinator, { scope: { departmentId: deptA, categoryId: catY } });
      await assign(coordinator, { scope: { programmeIds: [progA1] } });
      await assign(coordinator, { scope: {} });
      await assign(coordinator);

      const filter = await studentFilterFor(coordinator);
      expect(filter.$or).toHaveLength(2);
      expect(filter.$or).toEqual(
        expect.arrayContaining([
          { departmentId: deptA, categoryId: catY },
          { programmeId: { $in: [progA1] } },
        ])
      );
      expect(await listIds(filter)).toEqual(idsOf(profileAX1, profileAY2));
    });

    it('does not use scopes belonging to another coordinator', async () => {
      const other = await staff({ role: 'coordinator' });
      await assign(other, { scope: { departmentId: deptA } });

      expect(await canViewStudent(coordinator, profileAX1)).toBe(false);
      expect(await studentFilterFor(coordinator)).toBeNull();
    });
  });

  describe.each(['volunteer', 'training', 'student'])('%s', (role) => {
    it('gets false and a null filter, even with a scoped assignment', async () => {
      const user = await staff({ role, departmentId: deptA });
      if (role === 'volunteer') {
        await assign(user, { functions: ['registration_verification'], scope: { departmentId: deptA } });
      }

      expect(await loadScopedAssignments(user)).toEqual([]);
      expect(await canViewStudent(user, profileAX1)).toBe(false);
      expect(await canVerifyStudent(user, profileAX1)).toBe(false);
      expect(await studentFilterFor(user)).toBeNull();
    });
  });

  it('returns false and null when there is no user', async () => {
    expect(await canViewStudent(undefined, profileAX1)).toBe(false);
    expect(await canVerifyStudent(null, profileAX1)).toBe(false);
    expect(await studentFilterFor(undefined)).toBeNull();
    expect(await loadScopedAssignments(null)).toEqual([]);
  });
});
