const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const StudentProfile = require('../src/models/StudentProfile');
const TrainingSession = require('../src/models/TrainingSession');
const AuditLog = require('../src/models/AuditLog');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildStudentProfile,
} = require('./helpers/builders');

const create = (actor, body) =>
  request(app).post('/api/training').set(authHeader(actor)).send(body);
const patch = (actor, id, body) =>
  request(app).patch(`/api/training/${id}`).set(authHeader(actor)).send(body);
const list = (actor, query = {}) =>
  request(app).get('/api/training').set(authHeader(actor)).query(query);
const getOne = (actor, id) =>
  request(app).get(`/api/training/${id}`).set(authHeader(actor));
const register = (actor, id) =>
  request(app).post(`/api/training/${id}/register`).set(authHeader(actor));
const cancel = (actor, id) =>
  request(app).post(`/api/training/${id}/cancel`).set(authHeader(actor));
const attendance = (actor, id, body) =>
  request(app).patch(`/api/training/${id}/attendance`).set(authHeader(actor)).send(body);

const hour = 60 * 60 * 1000;

const futureSchedule = (overrides = {}) => {
  const start = overrides.start || new Date(Date.now() + 24 * hour);
  const end = overrides.end || new Date(start.getTime() + 2 * hour);
  return { start, end };
};

const sessionBody = (overrides = {}) => {
  const schedule = overrides.schedule || {
    start: '2030-06-01T10:00:00',
    end: '2030-06-01T12:00:00',
  };
  return {
    title: 'Resume Workshop',
    schedule,
    venue: 'Seminar Hall 2',
    capacity: 30,
    ...overrides,
    schedule,
  };
};

const createSessionDoc = async (createdBy, overrides = {}) => {
  const schedule = overrides.schedule || futureSchedule();
  return TrainingSession.create({
    title: overrides.title || 'Session',
    schedule,
    venue: overrides.venue || 'Hall A',
    capacity: overrides.capacity ?? 10,
    attendees: overrides.attendees || [],
    createdBy: createdBy._id || createdBy,
  });
};

let admin;
let training;
let poTech;
let poMgmt;
let coordinator;
let volunteer;
let deptA;
let deptB;
let tech;
let mgmt;
let progATech;
let progAMgmt;
let progBTech;
let enrollmentSeq;

const createStudent = async (prog, overrides = {}) => {
  enrollmentSeq += 1;
  const user = await createUser({
    role: 'student',
    name: overrides.name || `Student ${enrollmentSeq}`,
    departmentId: prog.departmentId,
    categoryId: prog.categoryId,
    email: overrides.email || `stu.train${enrollmentSeq}@college.edu`,
  });
  const profile = await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: prog._id,
      departmentId: prog.departmentId,
      categoryId: prog.categoryId,
      enrollmentNo: overrides.enrollmentNo || `TRN${enrollmentSeq}`,
      batch: 2027,
      verified: true,
    })
  );
  return { user, profile };
};

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    StudentProfile.init(),
    TrainingSession.init(),
    AuditLog.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();
  enrollmentSeq = 0;

  [deptA, deptB] = await Promise.all([
    Department.create(buildDepartment({ name: 'Dept A' })),
    Department.create(buildDepartment({ name: 'Dept B' })),
  ]);
  [tech, mgmt] = await Promise.all([
    Category.create(buildCategory({ name: 'Technical' })),
    Category.create(buildCategory({ name: 'Management' })),
  ]);
  [progATech, progAMgmt, progBTech] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: tech._id, name: 'A Tech' })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: mgmt._id, name: 'A Mgmt' })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: tech._id, name: 'B Tech' })),
  ]);

  admin = await createUser({ role: 'admin', name: 'Admin' });
  training = await createUser({ role: 'training', name: 'Trainer' });
  poTech = await createUser({
    role: 'po',
    name: 'PO Tech',
    departmentId: deptA._id,
    categoryId: tech._id,
  });
  poMgmt = await createUser({
    role: 'po',
    name: 'PO Mgmt',
    departmentId: deptA._id,
    categoryId: mgmt._id,
  });
  coordinator = await createUser({
    role: 'coordinator',
    name: 'Coord',
    departmentId: deptA._id,
  });
  volunteer = await createUser({
    role: 'volunteer',
    name: 'Vol',
    departmentId: deptA._id,
  });
});

describe('POST /api/training and PATCH /api/training/:id', () => {
  it('admin and training create with IST-without-offset stored as UTC and offset kept', async () => {
    const ist = await create(admin, sessionBody());
    expect(ist.status).toBe(201);
    expect(ist.headers['cache-control']).toBe('no-store');
    expect(ist.body.data).toMatchObject({
      title: 'Resume Workshop',
      venue: 'Seminar Hall 2',
      capacity: 30,
      registeredCount: 0,
      attendedCount: 0,
    });
    expect(ist.body.data.schedule.start).toBe('2030-06-01T04:30:00.000Z');
    expect(ist.body.data.schedule.end).toBe('2030-06-01T06:30:00.000Z');

    const withOffset = await create(
      training,
      sessionBody({
        title: 'Offset Session',
        schedule: {
          start: '2030-06-02T10:00:00+05:30',
          end: '2030-06-02T12:00:00+05:30',
        },
      })
    );
    expect(withOffset.status).toBe(201);
    expect(withOffset.body.data.schedule.start).toBe('2030-06-02T04:30:00.000Z');
    expect(withOffset.body.data.schedule.end).toBe('2030-06-02T06:30:00.000Z');
  });

  it('student, volunteer, coordinator and PO get 403 on create', async () => {
    const { user: student } = await createStudent(progATech);
    for (const actor of [student, volunteer, coordinator, poTech]) {
      expect((await create(actor, sessionBody())).status).toBe(403);
    }
  });

  it('rejects end before start, capacity bounds, long title, bad venue, unknown field and createdBy', async () => {
    expect(
      (
        await create(
          admin,
          sessionBody({
            schedule: { start: '2030-06-01T12:00:00', end: '2030-06-01T10:00:00' },
          })
        )
      ).status
    ).toBe(400);
    expect((await create(admin, sessionBody({ capacity: 0 }))).status).toBe(400);
    expect((await create(admin, sessionBody({ capacity: 1001 }))).status).toBe(400);
    expect((await create(admin, sessionBody({ title: 'x'.repeat(121) }))).status).toBe(400);
    expect((await create(admin, sessionBody({ venue: 'javascript:alert(1)' }))).status).toBe(400);
    expect((await create(admin, { ...sessionBody(), extra: 1 })).status).toBe(400);
    expect((await create(admin, { ...sessionBody(), createdBy: String(admin._id) })).status).toBe(
      400
    );
  });

  it('edits title, venue, schedule and capacity; refuses capacity below registered and ended sessions', async () => {
    const created = await create(admin, sessionBody({ capacity: 5 }));
    const id = created.body.data.id;

    const titled = await patch(admin, id, { title: 'Updated Title' });
    expect(titled.status).toBe(200);
    expect(titled.body.data.title).toBe('Updated Title');

    const venued = await patch(training, id, { venue: 'https://meet.example.com/room' });
    expect(venued.status).toBe(200);
    expect(venued.body.data.venue).toBe('https://meet.example.com/room');

    const scheduled = await patch(admin, id, {
      schedule: { start: '2030-07-01T09:00:00', end: '2030-07-01T11:00:00' },
    });
    expect(scheduled.status).toBe(200);
    expect(scheduled.body.data.schedule.start).toBe('2030-07-01T03:30:00.000Z');

    const { user: student } = await createStudent(progATech);
    const { user: student2 } = await createStudent(progATech);
    await TrainingSession.updateOne(
      { _id: id },
      {
        $set: {
          attendees: [
            { userId: student._id, registeredAt: new Date(), attended: false },
            { userId: student2._id, registeredAt: new Date(), attended: false },
          ],
        },
      }
    );
    const equalOk = await patch(admin, id, { capacity: 2 });
    expect(equalOk.status).toBe(200);
    expect(equalOk.body.data.capacity).toBe(2);

    const below = await patch(admin, id, { capacity: 1 });
    expect(below.status).toBe(409);
    expect(below.body.message).toBe(
      'Capacity cannot be below the number of registered attendees'
    );

    const ended = await createSessionDoc(admin, {
      schedule: {
        start: new Date(Date.now() - 3 * hour),
        end: new Date(Date.now() - hour),
      },
    });
    const endedRes = await patch(admin, ended._id, { title: 'Too late' });
    expect(endedRes.status).toBe(409);
    expect(endedRes.body.message).toBe('This session has already ended');
  });

  it('two simultaneous edits give one 200 and one 409; missing id gives 404', async () => {
    const created = await create(admin, sessionBody());
    const id = created.body.data.id;
    const [a, b] = await Promise.all([
      patch(admin, id, { title: 'Race A' }),
      patch(training, id, { title: 'Race B' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);

    expect((await patch(admin, oid(), { title: 'Gone' })).status).toBe(404);
    expect((await patch(admin, 'not-an-id', { title: 'Bad' })).status).toBe(404);
  });
});

describe('GET /api/training student list', () => {
  it('filters by when, exposes seats and registration for the caller only, and paginates', async () => {
    const { user: student } = await createStudent(progATech, { name: 'Caller Student' });
    const { user: other } = await createStudent(progATech, { name: 'Other Student' });

    const upcomingEarly = await createSessionDoc(admin, {
      title: 'Upcoming Early',
      schedule: futureSchedule({ start: new Date(Date.now() + 2 * hour) }),
      capacity: 2,
      attendees: [
        { userId: student._id, registeredAt: new Date(), attended: false },
        { userId: other._id, registeredAt: new Date(), attended: true },
      ],
    });
    const upcomingLate = await createSessionDoc(admin, {
      title: 'Upcoming Late',
      schedule: futureSchedule({ start: new Date(Date.now() + 10 * hour) }),
      capacity: 5,
    });
    const past = await createSessionDoc(admin, {
      title: 'Past Session',
      schedule: {
        start: new Date(Date.now() - 5 * hour),
        end: new Date(Date.now() - 3 * hour),
      },
    });

    const def = await list(student);
    expect(def.status).toBe(200);
    expect(def.body.data.map((row) => row.title)).toEqual(['Upcoming Early', 'Upcoming Late']);
    expect(def.body.meta).toEqual({ page: 1, limit: 20, total: 2 });

    const early = def.body.data[0];
    expect(early).toMatchObject({
      id: String(upcomingEarly._id),
      registeredCount: 2,
      seatsLeft: 0,
      registered: true,
      attended: false,
    });
    expect(early).not.toHaveProperty('attendees');
    const bodyText = JSON.stringify(def.body);
    expect(bodyText).not.toContain(String(other._id));
    expect(bodyText).not.toContain('Other Student');
    expect(bodyText).not.toContain(other.name);

    const pastList = await list(student, { when: 'past' });
    expect(pastList.body.data.map((row) => row.title)).toEqual(['Past Session']);
    expect(pastList.body.data[0].id).toBe(String(past._id));

    const all = await list(student, { when: 'all' });
    expect(all.body.data.map((row) => row.title)).toEqual([
      'Upcoming Late',
      'Upcoming Early',
      'Past Session',
    ]);

    const page = await list(student, { when: 'all', page: 2, limit: 1 });
    expect(page.body.data).toHaveLength(1);
    expect(page.body.data[0].title).toBe('Upcoming Early');
    expect(page.body.meta).toEqual({ page: 2, limit: 1, total: 3 });
  });

  it('coordinator and volunteer get 403', async () => {
    expect((await list(coordinator)).status).toBe(403);
    expect((await list(volunteer)).status).toBe(403);
  });
});

describe('POST /api/training/:id/register', () => {
  it('registers, refuses duplicates, closed, full and missing; races leave one winner', async () => {
    const { user: student } = await createStudent(progATech);
    const { user: student2 } = await createStudent(progATech);
    const session = await createSessionDoc(admin, { capacity: 2 });

    const okRes = await register(student, session._id);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toMatchObject({
      registered: true,
      registeredCount: 1,
      seatsLeft: 1,
      attended: false,
    });

    const twice = await register(student, session._id);
    expect(twice.status).toBe(409);
    expect(twice.body.message).toBe('You are already registered');

    const started = await createSessionDoc(admin, {
      schedule: {
        start: new Date(Date.now() - hour),
        end: new Date(Date.now() + hour),
      },
      capacity: 5,
    });
    const closed = await register(student2, started._id);
    expect(closed.status).toBe(409);
    expect(closed.body.message).toBe('Registration is closed because the session has started');

    const full = await createSessionDoc(admin, {
      capacity: 1,
      attendees: [{ userId: oid(), registeredAt: new Date(), attended: false }],
    });
    const fullRes = await register(student2, full._id);
    expect(fullRes.status).toBe(409);
    expect(fullRes.body.message).toBe('This session is full');

    expect((await register(student, oid())).status).toBe(404);

    const lastSeat = await createSessionDoc(admin, { capacity: 1, attendees: [] });
    const [raceA, raceB] = await Promise.all([
      register(student, lastSeat._id),
      register(student2, lastSeat._id),
    ]);
    expect([raceA.status, raceB.status].sort()).toEqual([200, 409]);
    const afterRace = await TrainingSession.findById(lastSeat._id).lean();
    expect(afterRace.attendees).toHaveLength(1);

    const doubleSelf = await createSessionDoc(admin, { capacity: 5, attendees: [] });
    const [selfA, selfB] = await Promise.all([
      register(student, doubleSelf._id),
      register(student, doubleSelf._id),
    ]);
    expect([selfA.status, selfB.status].sort()).toEqual([200, 409]);
    expect((await TrainingSession.findById(doubleSelf._id).lean()).attendees).toHaveLength(1);

    expect((await register(admin, session._id)).status).toBe(403);
    expect((await register(training, session._id)).status).toBe(403);
  });
});

describe('POST /api/training/:id/cancel', () => {
  it('cancels before start, refuses after start / attended / not registered, and allows re-register', async () => {
    const { user: student } = await createStudent(progATech);
    const session = await createSessionDoc(admin, { capacity: 3 });

    await register(student, session._id);
    const cancelled = await cancel(student, session._id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data).toMatchObject({
      registered: false,
      registeredCount: 0,
      seatsLeft: 3,
      attended: null,
    });

    const again = await register(student, session._id);
    expect(again.status).toBe(200);
    expect(again.body.data.registered).toBe(true);

    const started = await createSessionDoc(admin, {
      schedule: {
        start: new Date(Date.now() - hour),
        end: new Date(Date.now() + hour),
      },
      attendees: [{ userId: student._id, registeredAt: new Date(), attended: false }],
    });
    const afterStart = await cancel(student, started._id);
    expect(afterStart.status).toBe(409);

    const marked = await createSessionDoc(admin, {
      attendees: [{ userId: student._id, registeredAt: new Date(), attended: true }],
    });
    const attendedRes = await cancel(student, marked._id);
    expect(attendedRes.status).toBe(409);

    const notReg = await cancel(student, (await createSessionDoc(admin))._id);
    expect(notReg.status).toBe(409);
  });
});

describe('PATCH /api/training/:id/attendance', () => {
  it('marks attendance after start, reports notRegistered, validates ids and roles', async () => {
    const { user: a } = await createStudent(progATech, { name: 'Attend A' });
    const { user: b } = await createStudent(progATech, { name: 'Attend B' });
    const { user: c } = await createStudent(progATech, { name: 'Attend C' });
    const outsider = oid();

    const session = await createSessionDoc(admin, {
      schedule: {
        start: new Date(Date.now() - hour),
        end: new Date(Date.now() + hour),
      },
      attendees: [
        { userId: a._id, registeredAt: new Date(), attended: false },
        { userId: b._id, registeredAt: new Date(), attended: false },
        { userId: c._id, registeredAt: new Date(), attended: false },
      ],
    });

    const early = await createSessionDoc(admin, {
      schedule: futureSchedule(),
      attendees: [{ userId: a._id, registeredAt: new Date(), attended: false }],
    });
    expect((await attendance(admin, early._id, { attended: true, userIds: [String(a._id)] })).status).toBe(
      409
    );
    expect(
      (await attendance(admin, early._id, { attended: true, userIds: [String(a._id)] })).body.message
    ).toBe('Attendance can be marked once the session has started');

    const marked = await attendance(admin, session._id, {
      attended: true,
      userIds: [String(a._id), String(b._id), String(outsider)],
    });
    expect(marked.status).toBe(200);
    expect(marked.body.data.updated).toBe(2);
    expect(marked.body.data.notRegistered.map(String)).toEqual([String(outsider)]);

    const stored = await TrainingSession.findById(session._id).lean();
    const byId = new Map(stored.attendees.map((row) => [String(row.userId), row.attended]));
    expect(byId.get(String(a._id))).toBe(true);
    expect(byId.get(String(b._id))).toBe(true);
    expect(byId.get(String(c._id))).toBe(false);

    const clear = await attendance(training, session._id, {
      attended: false,
      userIds: [String(a._id)],
    });
    expect(clear.status).toBe(200);
    expect(clear.body.data.updated).toBe(1);
    expect(
      (await TrainingSession.findById(session._id).lean()).attendees.find(
        (row) => String(row.userId) === String(a._id)
      ).attended
    ).toBe(false);

    const hundred = Array.from({ length: 100 }, () => String(oid()));
    expect(
      (await attendance(admin, session._id, { attended: true, userIds: hundred })).status
    ).toBe(200);
    expect(
      (await attendance(admin, session._id, { attended: true, userIds: [...hundred, String(oid())] }))
        .status
    ).toBe(400);
    expect(
      (await attendance(admin, session._id, {
        attended: true,
        userIds: [String(a._id), String(a._id)],
      })).status
    ).toBe(400);
    expect(
      (await attendance(admin, session._id, {
        attended: true,
        userIds: [String(a._id)],
        extra: true,
      })).status
    ).toBe(400);

    const { user: student } = await createStudent(progATech);
    for (const actor of [student, volunteer, coordinator, poTech]) {
      expect(
        (await attendance(actor, session._id, { attended: true, userIds: [String(a._id)] })).status
      ).toBe(403);
    }
  });
});

describe('staff reads and PO scope', () => {
  it('admin and training get counts and attendee list; PO gets scoped counts and 403 on detail', async () => {
    const { user: techStudent } = await createStudent(progATech, {
      name: 'Tech Student',
      enrollmentNo: 'TECH001',
    });
    const { user: mgmtStudent } = await createStudent(progAMgmt, {
      name: 'Mgmt Student',
      enrollmentNo: 'MGMT001',
    });

    const session = await createSessionDoc(admin, {
      title: 'Mixed Session',
      capacity: 10,
      attendees: [
        { userId: techStudent._id, registeredAt: new Date('2030-01-01T00:00:00Z'), attended: true },
        { userId: mgmtStudent._id, registeredAt: new Date('2030-01-01T01:00:00Z'), attended: false },
      ],
    });

    const adminList = await list(admin, { when: 'all' });
    expect(adminList.status).toBe(200);
    expect(adminList.body.data[0]).toMatchObject({
      registeredCount: 2,
      attendedCount: 1,
    });

    const mgmtList = await list(poMgmt, { when: 'all' });
    expect(mgmtList.status).toBe(200);
    expect(mgmtList.body.data[0]).toMatchObject({
      registeredCount: 1,
      attendedCount: 0,
    });

    const techList = await list(poTech, { when: 'all' });
    expect(techList.body.data[0]).toMatchObject({
      registeredCount: 1,
      attendedCount: 1,
    });

    const detail = await getOne(admin, session._id);
    expect(detail.status).toBe(200);
    expect(detail.body.data.attendees).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: String(techStudent._id),
          name: 'Tech Student',
          enrollmentNo: 'TECH001',
          attended: true,
        }),
        expect.objectContaining({
          userId: String(mgmtStudent._id),
          name: 'Mgmt Student',
          enrollmentNo: 'MGMT001',
          attended: false,
        }),
      ])
    );

    expect((await getOne(training, session._id)).status).toBe(200);
    expect((await getOne(poMgmt, session._id)).status).toBe(403);
    expect((await getOne(poTech, session._id)).status).toBe(403);
  });

  it('loads attendees with one User query and one StudentProfile query', async () => {
    const s1 = await createStudent(progATech, { name: 'Q1' });
    const s2 = await createStudent(progATech, { name: 'Q2' });
    const s3 = await createStudent(progATech, { name: 'Q3' });
    const students = [s1, s2, s3];
    const session = await createSessionDoc(admin, {
      attendees: students.map(({ user }) => ({
        userId: user._id,
        registeredAt: new Date(),
        attended: false,
      })),
    });

    const userSpy = jest.spyOn(User, 'find');
    const profileSpy = jest.spyOn(StudentProfile, 'find');
    try {
      const res = await getOne(admin, session._id);
      expect(res.status).toBe(200);
      expect(res.body.data.attendees).toHaveLength(3);
      expect(userSpy).toHaveBeenCalledTimes(1);
      expect(profileSpy).toHaveBeenCalledTimes(1);
    } finally {
      userSpy.mockRestore();
      profileSpy.mockRestore();
    }
  });
});

describe('audit', () => {
  it('writes no audit entries for training actions', async () => {
    const before = await AuditLog.countDocuments();
    const { user: student } = await createStudent(progATech);
    const created = await create(admin, sessionBody());
    const id = created.body.data.id;
    await patch(admin, id, { title: 'Audited?' });
    await register(student, id);
    await cancel(student, id);
    await register(student, id);

    const started = await createSessionDoc(admin, {
      schedule: {
        start: new Date(Date.now() - hour),
        end: new Date(Date.now() + hour),
      },
      attendees: [{ userId: student._id, registeredAt: new Date(), attended: false }],
    });
    await attendance(admin, started._id, { attended: true, userIds: [String(student._id)] });

    expect(await AuditLog.countDocuments()).toBe(before);
  });
});
