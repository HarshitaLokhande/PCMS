const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Department = require('../models/Department');
const Category = require('../models/Category');
const { audit } = require('./auditService');
const { SYSTEM_EMAIL } = require('./systemUser');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { generateTempPassword } = require('../utils/tempPassword');
const { escapeRegex } = require('../utils/escapeRegex');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');
const emitter = require('../sockets/emitter');

const BCRYPT_ROUNDS = 10;

// Which roles each caller may create and edit here (D31). Admin and student accounts never appear.
const MANAGEABLE_ROLES = Object.freeze({
  admin: ['po', 'coordinator', 'volunteer', 'training'],
  po: ['coordinator', 'volunteer'],
});

const PO_EDITABLE_FIELDS = ['name', 'active'];
const ID_FIELDS = ['departmentId', 'categoryId'];
const PUBLIC_FIELDS = 'name email role departmentId categoryId active createdAt updatedAt';

const sameId = (a, b) => String(a ?? '') === String(b ?? '');

const manageableBy = (actor) => MANAGEABLE_ROLES[actor.role] || [];

async function assertActiveReference(Model, id, path) {
  if (!(await Model.exists({ _id: id, active: true }))) {
    throw badRequest(`${Model.modelName} does not exist or is inactive`, [
      { path, message: `${Model.modelName} does not exist or is inactive` },
    ]);
  }
}

async function assertReferences({ departmentId, categoryId }) {
  if (departmentId) await assertActiveReference(Department, departmentId, 'body.departmentId');
  if (categoryId) await assertActiveReference(Category, categoryId, 'body.categoryId');
}

const missingPoScope = (path) =>
  badRequest('A po account needs both departmentId and categoryId', [
    { path, message: 'Required for a po account' },
  ]);

// A PO creates only inside their own department and category; the ids come from the PO, not the body.
function resolveCreateScope(input, actor) {
  if (actor.role === 'admin') {
    if (input.role === 'po') {
      if (!input.departmentId) throw missingPoScope('body.departmentId');
      if (!input.categoryId) throw missingPoScope('body.categoryId');
    }
    return { departmentId: input.departmentId, categoryId: input.categoryId };
  }

  if (!actor.departmentId) throw forbidden('You have no department to create accounts in');
  if (input.departmentId && !sameId(input.departmentId, actor.departmentId)) {
    throw forbidden('You can only create accounts in your own department');
  }
  if (input.categoryId && !sameId(input.categoryId, actor.categoryId)) {
    throw forbidden('You can only create accounts in your own category');
  }
  return { departmentId: actor.departmentId, categoryId: actor.categoryId || undefined };
}

async function createUser(input, actor) {
  if (!manageableBy(actor).includes(input.role)) {
    throw forbidden(`You cannot create a ${input.role} account`);
  }
  const scope = resolveCreateScope(input, actor);
  await assertReferences(scope);

  if (await User.exists({ email: input.email })) {
    throw conflict('An account with this email already exists', [
      { path: 'email', message: 'Already exists' },
    ]);
  }

  const temporaryPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
  const user = new User({
    name: input.name,
    email: input.email,
    role: input.role,
    ...scope,
    passwordHash,
    active: true,
  });
  await user.save();
  const publicUser = user.toJSON();

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.USER_CREATED,
    entityType: 'User',
    entityId: user._id,
    after: publicUser,
  });

  return { user: publicUser, temporaryPassword };
}

const emptyPage = (page, limit) => ({ items: [], meta: { page, limit, total: 0 } });

async function listUsers({ page, limit, role, active, q }, actor) {
  const filter = { email: { $ne: SYSTEM_EMAIL } };
  if (active !== undefined) filter.active = active;
  if (role) filter.role = role;

  if (actor.role === 'po') {
    if (!actor.departmentId) return emptyPage(page, limit);
    const allowed = MANAGEABLE_ROLES.po;
    if (role && !allowed.includes(role)) return emptyPage(page, limit);
    filter.departmentId = actor.departmentId;
    if (!role) filter.role = { $in: allowed };
  }

  if (q) {
    const prefix = new RegExp(`^${escapeRegex(q)}`, 'i');
    filter.$or = [{ name: prefix }, { email: prefix }];
  }

  const [items, total] = await Promise.all([
    User.find(filter)
      .select(PUBLIC_FIELDS)
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  return { items, meta: { page, limit, total } };
}

function assertCanEdit(target, input, actor) {
  if (sameId(target._id, actor.id) && input.active !== undefined) {
    throw forbidden('You cannot change your own active flag');
  }
  if (!manageableBy(actor).includes(target.role)) {
    throw forbidden(`You cannot edit a ${target.role} account`);
  }
  if (actor.role === 'po') {
    if (!actor.departmentId || !sameId(target.departmentId, actor.departmentId)) {
      throw forbidden('You can only edit accounts in your own department');
    }
    const blocked = Object.keys(input).filter((field) => !PO_EDITABLE_FIELDS.includes(field));
    if (blocked.length > 0) {
      throw forbidden(`Only an admin can change ${blocked.join(', ')}`);
    }
  }
}

const pickChanges = (doc, input) =>
  Object.fromEntries(
    Object.entries(input).filter(([field, value]) =>
      ID_FIELDS.includes(field) ? !sameId(value, doc[field]) : value !== doc[field]
    )
  );

async function updateUser(id, input, actor) {
  const user = await User.findById(id);
  if (!user) throw notFound('User not found');
  assertCanEdit(user, input, actor);

  if (user.role === 'po') {
    if (input.departmentId === null) throw missingPoScope('body.departmentId');
    if (input.categoryId === null) throw missingPoScope('body.categoryId');
  }

  const changes = pickChanges(user, input);
  if (Object.keys(changes).length === 0) return user.toJSON();
  await assertReferences(changes);

  const before = user.toObject();
  for (const [field, value] of Object.entries(changes)) {
    user.set(field, value === null ? undefined : value);
  }
  await user.save();

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.USER_UPDATED,
    entityType: 'User',
    entityId: user._id,
    before,
    after: user.toObject(),
  });

  // D224: deactivate or role change drops every live socket of that user.
  if (changes.active === false || Object.prototype.hasOwnProperty.call(changes, 'role')) {
    emitter.safely(() => emitter.disconnectUser(String(user._id)));
  }

  return user.toJSON();
}

module.exports = { createUser, listUsers, updateUser };
