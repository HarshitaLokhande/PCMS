const { audit } = require('../src/services/auditService');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const AuditLog = require('../src/models/AuditLog');
const { oid } = require('./helpers/builders');

const APPEND_ONLY = /append-only/;

const buildEntry = (overrides = {}) => ({
  actorId: oid(),
  action: AUDIT_ACTIONS.OFFER_STATUS_CHANGED,
  entityType: 'Offer',
  entityId: oid(),
  ...overrides,
});

beforeAll(async () => {
  await AuditLog.init();
});

describe('audit()', () => {
  it('stores all fields and an at date', async () => {
    const input = buildEntry({
      driveId: oid(),
      before: { status: 'Selected' },
      after: { status: 'Accepted' },
      reason: 'Student accepted the offer',
    });

    const saved = await audit(input);
    const stored = await AuditLog.findById(saved._id).lean();

    expect(stored.actorId).toEqual(input.actorId);
    expect(stored.action).toBe('OFFER_STATUS_CHANGED');
    expect(stored.entityType).toBe('Offer');
    expect(stored.entityId).toEqual(input.entityId);
    expect(stored.driveId).toEqual(input.driveId);
    expect(stored.before).toEqual({ status: 'Selected' });
    expect(stored.after).toEqual({ status: 'Accepted' });
    expect(stored.reason).toBe('Student accepted the offer');
    expect(stored.at).toBeInstanceOf(Date);
  });

  it('throws when actorId is missing', async () => {
    const input = buildEntry();
    delete input.actorId;
    await expect(audit(input)).rejects.toThrow(/actorId/);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it.each(['offer_status_changed', 'OfferStatusChanged', 'OFFER STATUS', '_OFFER', 'OFFER__X'])(
    'rejects action %p',
    async (action) => {
      await expect(audit(buildEntry({ action }))).rejects.toThrow(/UPPERCASE_WITH_UNDERSCORES/);
    }
  );

  it('strips sensitive keys from before and after, including nested ones', async () => {
    const saved = await audit(
      buildEntry({
        entityType: 'User',
        before: {
          email: 'asha@college.edu',
          passwordHash: 'hash',
          resetTokenHash: 'reset',
          resetTokenExpires: new Date(),
          profile: { name: 'Asha', token: 'secret' },
          sessions: [{ device: 'phone', token: 'secret' }],
        },
        after: {
          email: 'asha@college.edu',
          nested: { deeper: { passwordHash: 'hash', keep: 1 } },
        },
      })
    );

    const stored = await AuditLog.findById(saved._id).lean();
    expect(stored.before).toEqual({
      email: 'asha@college.edu',
      profile: { name: 'Asha' },
      sessions: [{ device: 'phone' }],
    });
    expect(stored.after).toEqual({
      email: 'asha@college.edu',
      nested: { deeper: { keep: 1 } },
    });
  });
});

describe('AuditLog append-only', () => {
  it('allows inserts through create, insertMany and save on a new document', async () => {
    await AuditLog.create(buildEntry());
    await AuditLog.insertMany([buildEntry(), buildEntry()]);
    await new AuditLog(buildEntry()).save();
    expect(await AuditLog.countDocuments()).toBe(4);
  });

  it('rejects AuditLog.updateOne', async () => {
    const entry = await audit(buildEntry());
    await expect(
      AuditLog.updateOne({ _id: entry._id }, { $set: { reason: 'edited' } })
    ).rejects.toThrow(APPEND_ONLY);
    const stored = await AuditLog.findById(entry._id).lean();
    expect(stored.reason).toBeUndefined();
  });

  it('rejects AuditLog.deleteMany', async () => {
    await audit(buildEntry());
    await expect(AuditLog.deleteMany({})).rejects.toThrow(APPEND_ONLY);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it('rejects findOneAndUpdate and document deleteOne', async () => {
    const entry = await audit(buildEntry());
    await expect(
      AuditLog.findOneAndUpdate({ _id: entry._id }, { reason: 'edited' })
    ).rejects.toThrow(APPEND_ONLY);
    await expect(entry.deleteOne()).rejects.toThrow(APPEND_ONLY);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it('rejects save() on an existing entry', async () => {
    const entry = await audit(buildEntry());
    entry.reason = 'edited';
    await expect(entry.save()).rejects.toThrow(APPEND_ONLY);
    const stored = await AuditLog.findById(entry._id).lean();
    expect(stored.reason).toBeUndefined();
  });
});

describe('AuditLog history', () => {
  it('returns entries for one entity newest first when sorted by at descending', async () => {
    const entityId = oid();
    const times = ['2026-11-01T10:00:00Z', '2026-11-03T10:00:00Z', '2026-11-02T10:00:00Z'];
    await AuditLog.insertMany(
      times.map((t) => buildEntry({ entityId, at: new Date(t), reason: t }))
    );
    await AuditLog.create(buildEntry({ at: new Date('2026-11-04T10:00:00Z') }));

    const history = await AuditLog.find({ entityType: 'Offer', entityId }).sort({ at: -1 }).lean();

    expect(history.map((e) => e.reason)).toEqual([
      '2026-11-03T10:00:00Z',
      '2026-11-02T10:00:00Z',
      '2026-11-01T10:00:00Z',
    ]);
  });
});
