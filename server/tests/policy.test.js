const config = require('../src/config/env');
const PolicyRule = require('../src/models/PolicyRule');
const {
  seedDefaultPolicy,
  getPolicy,
  refreshPolicyCache,
  _resetPolicyCacheForTests,
} = require('../src/services/policyService');

const TTL_MS = config.policyCacheTtlSeconds * 1000;

// data_model.md section 5
const EXPECTED_DEFAULTS = [
  { key: 'onePerOffer', value: true },
  { key: 'blockTrigger', value: 'selection' },
  { key: 'dreamMode', value: 'cpcFlag' },
  { key: 'maxDreamOffers', value: null },
  { key: 'rejectedOfferStillPlaced', value: true },
  { key: 'companyCancelUnblocks', value: true },
  { key: 'internshipBlocksFullTime', value: true },
  { key: 'dreamAllowedDuringInternship', value: true },
  { key: 'offerChoiceDeadlineDays', value: 3 },
  { key: 'multiOfferFallback', value: 'earliestJoiningDate' },
  { key: 'debarDrivesDefault', value: 3 },
  { key: 'autoProposeDebarment', value: true },
  { key: 'registrationWindowDays', value: 2 },
  { key: 'criteriaLockAfterPublish', value: true },
  { key: 'registrationReopen', value: 'never' },
  { key: 'maxActiveBacklogsDefault', value: 0 },
];

let clockOffsetMs;

beforeAll(async () => {
  await PolicyRule.init();
});

beforeEach(() => {
  _resetPolicyCacheForTests();
  clockOffsetMs = 0;
  const realNow = Date.now.bind(Date);
  jest.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffsetMs);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('seedDefaultPolicy()', () => {
  it('inserts exactly the 16 default settings as active global rules', async () => {
    const result = await seedDefaultPolicy();

    expect(result).toEqual({ inserted: 16, skipped: 0 });
    const rules = await PolicyRule.find().lean();
    expect(rules.map(({ key, value, scope, active }) => ({ key, value, scope, active })))
      .toEqual(
        expect.arrayContaining(
          EXPECTED_DEFAULTS.map((d) => ({ ...d, scope: 'global', active: true }))
        )
      );
    expect(rules).toHaveLength(EXPECTED_DEFAULTS.length);
  });

  it('inserts nothing when run a second time', async () => {
    await seedDefaultPolicy();
    const second = await seedDefaultPolicy();

    expect(second).toEqual({ inserted: 0, skipped: 16 });
    expect(await PolicyRule.countDocuments()).toBe(16);
  });

  it('does not overwrite a value changed after the first seed', async () => {
    await seedDefaultPolicy();
    await PolicyRule.updateOne({ key: 'offerChoiceDeadlineDays' }, { $set: { value: 5 } });

    await seedDefaultPolicy();

    const rule = await PolicyRule.findOne({ key: 'offerChoiceDeadlineDays' }).lean();
    expect(rule.value).toBe(5);
  });

  it('inserts only the missing keys', async () => {
    await PolicyRule.create({ key: 'onePerOffer', value: false });

    const result = await seedDefaultPolicy();

    expect(result).toEqual({ inserted: 15, skipped: 1 });
    expect((await PolicyRule.findOne({ key: 'onePerOffer' }).lean()).value).toBe(false);
  });
});

describe('getPolicy()', () => {
  it('returns the seeded values as a plain key-value object', async () => {
    await seedDefaultPolicy();

    const policy = await getPolicy();

    expect(Object.keys(policy)).toHaveLength(16);
    expect(policy.onePerOffer).toBe(true);
    expect(policy.offerChoiceDeadlineDays).toBe(3);
    expect(policy.registrationReopen).toBe('never');
    expect(policy).toHaveProperty('maxDreamOffers', null);
    expect(policy.maxActiveBacklogsDefault).toBe(0);
  });

  it('keeps the cached value after a direct database change until refreshPolicyCache()', async () => {
    await seedDefaultPolicy();
    expect((await getPolicy()).offerChoiceDeadlineDays).toBe(3);

    await PolicyRule.updateOne({ key: 'offerChoiceDeadlineDays' }, { $set: { value: 7 } });
    expect((await getPolicy()).offerChoiceDeadlineDays).toBe(3);

    await refreshPolicyCache();
    expect((await getPolicy()).offerChoiceDeadlineDays).toBe(7);
  });

  it('reloads by itself once the TTL has passed', async () => {
    await seedDefaultPolicy();
    await PolicyRule.updateOne({ key: 'debarDrivesDefault' }, { $set: { value: 6 } });

    clockOffsetMs = TTL_MS - 1000;
    expect((await getPolicy()).debarDrivesDefault).toBe(3);

    clockOffsetMs = TTL_MS + 1000;
    expect((await getPolicy()).debarDrivesDefault).toBe(6);
  });

  it('loads from the database when the cache is empty', async () => {
    await PolicyRule.create({ key: 'onePerOffer', value: false });

    expect(await getPolicy()).toEqual({ onePerOffer: false });
  });

  it('excludes inactive rules and rules outside the global scope', async () => {
    await PolicyRule.create([
      { key: 'onePerOffer', value: true },
      { key: 'dreamMode', value: 'cpcFlag', active: false },
      { key: 'registrationReopen', value: 'poOnly', scope: 'not-global' },
    ]);

    expect(await getPolicy()).toEqual({ onePerOffer: true });
  });

  it('returns a copy, so callers cannot change the cache', async () => {
    await seedDefaultPolicy();

    const policy = await getPolicy();
    policy.onePerOffer = false;

    expect((await getPolicy()).onePerOffer).toBe(true);
  });
});
