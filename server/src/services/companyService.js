const Company = require('../models/Company');
const { audit } = require('./auditService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { escapeRegex } = require('../utils/escapeRegex');
const { conflict, notFound } = require('../utils/AppError');

const exactNameIgnoringCase = (name) => new RegExp(`^${escapeRegex(name)}$`, 'i');

const duplicateName = () =>
  conflict('A company with this name already exists', [{ path: 'name', message: 'Already exists' }]);

// Names are unique ignoring case (D79); the unique index on name only catches exact duplicates.
async function assertNameFree(name, exceptId) {
  const filter = { name: exactNameIgnoringCase(name) };
  if (exceptId) filter._id = { $ne: exceptId };
  if (await Company.exists(filter)) throw duplicateName();
}

const contactsKey = (contacts = []) =>
  JSON.stringify(contacts.map(({ name, email, phone }) => ({ name, email, phone })));

// Keeps only the fields whose value differs from the stored one.
function pickChanges(doc, input) {
  const changes = {};
  if (input.name !== undefined && input.name !== doc.name) changes.name = input.name;
  if (input.details !== undefined && input.details !== (doc.details ?? '')) changes.details = input.details;
  if (input.contacts !== undefined && contactsKey(input.contacts) !== contactsKey(doc.toObject().contacts)) {
    changes.contacts = input.contacts;
  }
  return changes;
}

async function loadCompany(id) {
  const company = await Company.findById(id);
  if (!company) throw notFound('Company not found');
  return company;
}

async function listCompanies({ page, limit, q }) {
  const filter = q ? { name: new RegExp(`^${escapeRegex(q)}`, 'i') } : {};
  const [items, total] = await Promise.all([
    Company.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Company.countDocuments(filter),
  ]);
  return { items, meta: { page, limit, total } };
}

async function getCompany(id) {
  return (await loadCompany(id)).toObject();
}

async function createCompany({ name, details, contacts }, actor) {
  await assertNameFree(name);

  const company = new Company({ name, details, contacts });
  await company.save();

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.COMPANY_CREATED,
    entityType: 'Company',
    entityId: company._id,
    after: company.toObject(),
  });
  return company.toObject();
}

async function updateCompany(id, input, actor) {
  const company = await loadCompany(id);
  const changes = pickChanges(company, input);
  if (Object.keys(changes).length === 0) return company.toObject();

  if (changes.name !== undefined) await assertNameFree(changes.name, company._id);

  const before = company.toObject();
  company.set(changes);
  await company.save();

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.COMPANY_UPDATED,
    entityType: 'Company',
    entityId: company._id,
    before,
    after: company.toObject(),
  });
  return company.toObject();
}

module.exports = { listCompanies, getCompany, createCompany, updateCompany };
