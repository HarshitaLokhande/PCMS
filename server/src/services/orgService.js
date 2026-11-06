const Department = require('../models/Department');
const Category = require('../models/Category');
const Programme = require('../models/Programme');
const { audit } = require('./auditService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');

const PROGRAMME_FIELDS = ['name', 'active', 'durationSemesters', 'placementStartsAfterSemester'];
const NAMED_FIELDS = ['name', 'active'];

const activeFilter = (active) => (active === undefined ? {} : { active });

// Keeps only the requested fields whose value differs from the stored one.
const pickChanges = (doc, input, fields) =>
  Object.fromEntries(
    fields
      .filter((field) => input[field] !== undefined && input[field] !== doc[field])
      .map((field) => [field, input[field]])
  );

const recordChange = (actor, entityType, doc, before) =>
  audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.STRUCTURE_CHANGED,
    entityType,
    entityId: doc._id,
    before,
    after: doc.toObject(),
  });

const duplicateName = (label) =>
  conflict(`A ${label} with this name already exists`, [{ path: 'name', message: 'Already exists' }]);

async function loadById(Model, id) {
  const doc = await Model.findById(id);
  if (!doc) throw notFound(`${Model.modelName} not found`);
  return doc;
}

// Departments and categories share the same shape (name, active), so they share these helpers.

function listNamed(Model, { active }) {
  return Model.find(activeFilter(active)).sort({ name: 1 }).lean();
}

async function createNamed(Model, { name }, actor) {
  const label = Model.modelName.toLowerCase();
  if (await Model.exists({ name })) throw duplicateName(label);

  const doc = new Model({ name });
  await doc.save();
  await recordChange(actor, Model.modelName, doc, null);
  return doc.toObject();
}

async function updateNamed(Model, id, input, actor) {
  const doc = await loadById(Model, id);
  const changes = pickChanges(doc, input, NAMED_FIELDS);
  if (Object.keys(changes).length === 0) return doc.toObject();

  if (changes.name !== undefined && (await Model.exists({ name: changes.name, _id: { $ne: doc._id } }))) {
    throw duplicateName(Model.modelName.toLowerCase());
  }

  const before = doc.toObject();
  doc.set(changes);
  await doc.save();
  await recordChange(actor, Model.modelName, doc, before);
  return doc.toObject();
}

const listDepartments = (query) => listNamed(Department, query);
const createDepartment = (input, actor) => createNamed(Department, input, actor);
const updateDepartment = (id, input, actor) => updateNamed(Department, id, input, actor);

const listCategories = (query) => listNamed(Category, query);
const createCategory = (input, actor) => createNamed(Category, input, actor);
const updateCategory = (id, input, actor) => updateNamed(Category, id, input, actor);

// A PO manages programmes only in their own department (D29). A PO without a department has none.
function assertProgrammeScope(actor, departmentId) {
  if (actor.role === 'admin') return;
  if (!actor.departmentId || actor.departmentId !== String(departmentId)) {
    throw forbidden('You can only manage programmes in your own department');
  }
}

async function assertActiveReference(Model, id, path) {
  if (!(await Model.exists({ _id: id, active: true }))) {
    throw badRequest(`${Model.modelName} does not exist or is inactive`, [
      { path, message: `${Model.modelName} does not exist or is inactive` },
    ]);
  }
}

function listProgrammes({ departmentId, categoryId, active }) {
  const filter = { ...activeFilter(active) };
  if (departmentId) filter.departmentId = departmentId;
  if (categoryId) filter.categoryId = categoryId;
  return Programme.find(filter).sort({ name: 1 }).lean();
}

async function createProgramme(input, actor) {
  const { name, departmentId, categoryId, durationSemesters, placementStartsAfterSemester } = input;
  assertProgrammeScope(actor, departmentId);
  await assertActiveReference(Department, departmentId, 'body.departmentId');
  await assertActiveReference(Category, categoryId, 'body.categoryId');
  if (await Programme.exists({ departmentId, name })) throw duplicateName('programme in this department');

  // Built with new + save() so the placement-start default and validators run (D20).
  const doc = new Programme({ name, departmentId, categoryId, durationSemesters, placementStartsAfterSemester });
  await doc.save();
  await recordChange(actor, 'Programme', doc, null);
  return doc.toObject();
}

async function updateProgramme(id, input, actor) {
  const doc = await loadById(Programme, id);
  assertProgrammeScope(actor, doc.departmentId);

  const changes = pickChanges(doc, input, PROGRAMME_FIELDS);
  if (Object.keys(changes).length === 0) return doc.toObject();

  const duration = changes.durationSemesters ?? doc.durationSemesters;
  const start = changes.placementStartsAfterSemester ?? doc.placementStartsAfterSemester;
  if (start > duration) {
    throw badRequest('placementStartsAfterSemester cannot be larger than durationSemesters', [
      {
        path: 'body.durationSemesters',
        message: `Placement starts after semester ${start}, which is beyond ${duration} semesters`,
      },
    ]);
  }

  if (
    changes.name !== undefined &&
    (await Programme.exists({ departmentId: doc.departmentId, name: changes.name, _id: { $ne: doc._id } }))
  ) {
    throw duplicateName('programme in this department');
  }

  const before = doc.toObject();
  doc.set(changes);
  await doc.save();
  await recordChange(actor, 'Programme', doc, before);
  return doc.toObject();
}

module.exports = {
  listDepartments,
  createDepartment,
  updateDepartment,
  listCategories,
  createCategory,
  updateCategory,
  listProgrammes,
  createProgramme,
  updateProgramme,
};
