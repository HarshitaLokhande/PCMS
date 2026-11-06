const request = require('supertest');
const app = require('../src/app');
const PolicyRule = require('../src/models/PolicyRule');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { POLICY_KEYS } = require('../src/routes/policySchemas');
const { seedDefaultPolicy, getPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
const { oid } = require('./helpers/builders');

// data_model.md section 5, kept here on purpose (see D23).
const SECTION_5_KEYS = [
  'onePerOffer',
  'blockTrigger',
  'dreamMode',
  'maxDreamOffers',
  'rejectedOfferStillPlaced',
  'companyCancelUnblocks',
  'internshipBlocksFullTime',
  'dreamAllowedDuringInternship',
  'offerChoiceDeadlineDays',
  'multiOfferFallback',
  'debarDrivesDefault',
  'autoProposeDebarment',
  'registrationWindowDays',
  'criteriaLockAfterPublish',
  'registrationReopen',
  'maxActiveBacklogsDefault',
];

const BOOLEAN_KEYS = [
  'onePerOffer',
  'rejectedOfferStillPlaced',
  'companyCancelUnblocks',
  'internshipBlocksFullTime',
  'dreamAllowedDuringInternship',
  'autoProposeDebarment',
  'criteriaLockAfterPublish',
];

const policyAudits = () => AuditLog.find({ action: AUDIT_ACTIONS.POLICY_UPDATED }).sort({ at: 1 }).lean();
const storedValue = async (key) => (await PolicyRule.findOne({ key }).lean()).value;

beforeAll(async () => {
  await PolicyRule.init();
});

let admin;
let po;
let student;

beforeEach(async () => {
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: oid() });
  student = await createUser({ role: 'student' });
});

const patchPolicy = (user, key, body) => request(app).patch(`/api/policy/${key}`).set(authHeader(user)).send(body);

describe('validators', () => {
  it('has exactly one validator for every key in data_model.md section 5', () => {
    expect([...POLICY_KEYS].sort()).toEqual([...SECTION_5_KEYS].sort());
  });
});

describe('authentication and roles', () => {
  it('no token returns 401 for GET and PATCH', async () => {
    const get = await request(app).get('/api/policy');
    const patch = await request(app).patch('/api/policy/registrationWindowDays').send({ value: 3 });

    expect(get.status).toBe(401);
    expect(patch.status).toBe(401);
  });

  it('a student gets 403 for GET and PATCH', async () => {
    const get = await request(app).get('/api/policy').set(authHeader(student));
    const patch = await patchPolicy(student, 'registrationWindowDays', { value: 3 });

    expect(get.status).toBe(403);
    expect(patch.status).toBe(403);
    expect(patch.body.code).toBe('FORBIDDEN');
  });

  it('a po can read the policy but PATCH is 403', async () => {
    const get = await request(app).get('/api/policy').set(authHeader(po));
    const patch = await patchPolicy(po, 'registrationWindowDays', { value: 3 });

    expect(get.status).toBe(200);
    expect(patch.status).toBe(403);
    expect(await storedValue('registrationWindowDays')).toBe(2);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it.each(['coordinator', 'volunteer', 'training'])('a %s gets 403 on GET', async (role) => {
    const user = await createUser({ role });

    const res = await request(app).get('/api/policy').set(authHeader(user));

    expect(res.status).toBe(403);
  });
});

describe('GET /api/policy', () => {
  it('returns all 16 settings as an array of { key, value }', async () => {
    const res = await request(app).get('/api/policy').set(authHeader(admin));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(16);
    expect(res.body.data).toEqual(
      expect.arrayContaining([
        { key: 'registrationWindowDays', value: 2 },
        { key: 'maxDreamOffers', value: null },
        { key: 'registrationReopen', value: 'never' },
      ])
    );
    for (const entry of res.body.data) expect(Object.keys(entry).sort()).toEqual(['key', 'value']);
  });
});

describe('PATCH /api/policy/:key', () => {
  it('registrationWindowDays 2 to 3 persists, is audited and takes effect without a restart (ORG-5)', async () => {
    expect((await getPolicy()).registrationWindowDays).toBe(2);

    const res = await patchPolicy(admin, 'registrationWindowDays', { value: 3, reason: 'Exam week' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { key: 'registrationWindowDays', value: 3 } });
    expect(await storedValue('registrationWindowDays')).toBe(3);

    const entries = await policyAudits();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      entityType: 'PolicyRule',
      before: { key: 'registrationWindowDays', value: 2 },
      after: { key: 'registrationWindowDays', value: 3 },
      reason: 'Exam week',
    });
    expect(String(entries[0].actorId)).toBe(String(admin._id));
    const rule = await PolicyRule.findOne({ key: 'registrationWindowDays' }).lean();
    expect(String(entries[0].entityId)).toBe(String(rule._id));

    expect((await getPolicy()).registrationWindowDays).toBe(3);
  });

  it('the reason is optional', async () => {
    const res = await patchPolicy(admin, 'onePerOffer', { value: false });

    expect(res.status).toBe(200);
    expect(await storedValue('onePerOffer')).toBe(false);
    const [entry] = await policyAudits();
    expect(entry.reason).toBeUndefined();
  });

  it('an unchanged value returns 200 and writes no audit entry', async () => {
    const res = await patchPolicy(admin, 'registrationWindowDays', { value: 2 });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ key: 'registrationWindowDays', value: 2 });
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('a second identical PATCH writes no new audit entry', async () => {
    await patchPolicy(admin, 'debarDrivesDefault', { value: 5 });
    const res = await patchPolicy(admin, 'debarDrivesDefault', { value: 5 });

    expect(res.status).toBe(200);
    expect(await policyAudits()).toHaveLength(1);
  });

  it.each(BOOLEAN_KEYS)('a string for the boolean key %s returns 400 naming the key', async (key) => {
    const res = await patchPolicy(admin, key, { value: 'false' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toContain(key);
    expect(res.body.details[0].path).toBe('body.value');
    expect(await storedValue(key)).toBe(true);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('registrationReopen "sometimes" returns 400, "poOnly" is accepted', async () => {
    const bad = await patchPolicy(admin, 'registrationReopen', { value: 'sometimes' });
    const good = await patchPolicy(admin, 'registrationReopen', { value: 'poOnly' });

    expect(bad.status).toBe(400);
    expect(bad.body.message).toContain('registrationReopen');
    expect(good.status).toBe(200);
    expect(await storedValue('registrationReopen')).toBe('poOnly');
  });

  it('maxDreamOffers accepts a positive integer and null', async () => {
    const two = await patchPolicy(admin, 'maxDreamOffers', { value: 2 });
    const unlimited = await patchPolicy(admin, 'maxDreamOffers', { value: null });

    expect(two.status).toBe(200);
    expect(unlimited.status).toBe(200);
    expect(unlimited.body.data).toEqual({ key: 'maxDreamOffers', value: null });
    expect(await storedValue('maxDreamOffers')).toBeNull();
    expect((await getPolicy()).maxDreamOffers).toBeNull();
    const entries = await policyAudits();
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({ before: { value: 2 }, after: { value: null } });
  });

  it.each([0, -1, 1.5, '2'])('maxDreamOffers %p returns 400', async (value) => {
    const res = await patchPolicy(admin, 'maxDreamOffers', { value });

    expect(res.status).toBe(400);
  });

  it.each([
    ['blockTrigger', 'x'],
    ['dreamMode', 'packageBased'],
    ['multiOfferFallback', 'latestJoiningDate'],
  ])('%s only allows its single version-1 value (%p gives 400)', async (key, value) => {
    const res = await patchPolicy(admin, key, { value });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain(key);
  });

  it.each([
    ['offerChoiceDeadlineDays', 0],
    ['offerChoiceDeadlineDays', 31],
    ['offerChoiceDeadlineDays', 2.5],
    ['debarDrivesDefault', 0],
    ['debarDrivesDefault', 21],
    ['registrationWindowDays', 0],
    ['registrationWindowDays', 31],
    ['registrationWindowDays', '3'],
    ['maxActiveBacklogsDefault', -1],
    ['maxActiveBacklogsDefault', 21],
  ])('%s = %p returns 400', async (key, value) => {
    const res = await patchPolicy(admin, key, { value });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain(key);
  });

  it.each([
    ['offerChoiceDeadlineDays', 30],
    ['debarDrivesDefault', 20],
    ['registrationWindowDays', 1],
    ['maxActiveBacklogsDefault', 0],
    ['maxActiveBacklogsDefault', 20],
  ])('%s = %p is accepted', async (key, value) => {
    const res = await patchPolicy(admin, key, { value });

    expect(res.status).toBe(200);
    expect(await storedValue(key)).toBe(value);
  });

  it.each(['notASetting', 'toString', 'constructor'])('unknown key %s returns 404', async (key) => {
    const res = await patchPolicy(admin, key, { value: true });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('a missing value returns 400', async () => {
    const res = await patchPolicy(admin, 'onePerOffer', { reason: 'no value' });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('onePerOffer');
  });

  it('extra body fields return 400', async () => {
    const res = await patchPolicy(admin, 'onePerOffer', { value: false, scope: 'department' });

    expect(res.status).toBe(400);
    expect(await storedValue('onePerOffer')).toBe(true);
  });

  it('a known key with no stored rule returns 404', async () => {
    await PolicyRule.deleteOne({ key: 'autoProposeDebarment' });

    const res = await patchPolicy(admin, 'autoProposeDebarment', { value: false });

    expect(res.status).toBe(404);
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});
