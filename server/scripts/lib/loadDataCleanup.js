// Shared removal of load-seed tagged data (D286). Used by seedLoad and removeLoad.

const LOAD_EMAIL_DOMAIN = 'load.pcms.local';
const LOAD_COMPANY_PREFIX = 'Load Test Co';

const emailDomainRegex = new RegExp(`@${LOAD_EMAIL_DOMAIN.replace(/\./g, '\\.')}$`, 'i');
const companyNameRegex = new RegExp(`^${LOAD_COMPANY_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

async function removeLoadData() {
  const User = require('../../src/models/User');
  const StudentProfile = require('../../src/models/StudentProfile');
  const Company = require('../../src/models/Company');
  const Drive = require('../../src/models/Drive');
  const Application = require('../../src/models/Application');
  const Offer = require('../../src/models/Offer');
  const Notification = require('../../src/models/Notification');
  const QueueEntry = require('../../src/models/QueueEntry');

  const loadUsers = await User.find({ email: emailDomainRegex }).select('_id').lean();
  const userIds = loadUsers.map((u) => u._id);

  const companies = await Company.find({ name: companyNameRegex }).select('_id').lean();
  const companyIds = companies.map((c) => c._id);

  const drives = await Drive.find({ companyId: { $in: companyIds } }).select('_id').lean();
  const driveIds = drives.map((d) => d._id);

  const studentOrDrive = {
    $or: [{ studentId: { $in: userIds } }, { driveId: { $in: driveIds } }],
  };

  const [offers, applications, notifications, queueEntries, driveResult, companyResult, profiles, users] =
    await Promise.all([
      Offer.deleteMany(studentOrDrive),
      Application.deleteMany(studentOrDrive),
      Notification.deleteMany({ userId: { $in: userIds } }),
      QueueEntry.deleteMany(studentOrDrive),
      Drive.deleteMany({ _id: { $in: driveIds } }),
      Company.deleteMany({ _id: { $in: companyIds } }),
      StudentProfile.deleteMany({ userId: { $in: userIds } }),
      User.deleteMany({ _id: { $in: userIds } }),
    ]);

  return {
    users: users.deletedCount,
    profiles: profiles.deletedCount,
    companies: companyResult.deletedCount,
    drives: driveResult.deletedCount,
    applications: applications.deletedCount,
    offers: offers.deletedCount,
    notifications: notifications.deletedCount,
    queueEntries: queueEntries.deletedCount,
  };
}

module.exports = {
  LOAD_EMAIL_DOMAIN,
  LOAD_COMPANY_PREFIX,
  removeLoadData,
};
