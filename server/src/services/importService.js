const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { parse } = require('csv-parse/sync');
const User = require('../models/User');
const Department = require('../models/Department');
const Programme = require('../models/Programme');
const StudentProfile = require('../models/StudentProfile');
const { audit } = require('./auditService');
const { canVerifyStudent } = require('./studentScopeService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { generateTempPassword } = require('../utils/tempPassword');
const logger = require('../utils/logger');
const { badRequest } = require('../utils/AppError');
const { escapeRegex } = require('../utils/escapeRegex');
const { emailField } = require('../routes/authSchemas');
const {
  nameField,
  enrollmentNoField,
  batchField,
  completedSemestersField,
  cgpaField,
  percentField,
  backlogsField,
} = require('../routes/studentSchemas');

const BCRYPT_ROUNDS = 10;
const MAX_DATA_ROWS = 100;
const IMPORT_REASON = 'Student CSV import';

// D54 column names. Headers are matched trimmed and in any letter case.
const COLUMNS = [
  'name',
  'email',
  'enrollmentNo',
  'department',
  'programme',
  'batch',
  'completedSemesters',
  'cgpa',
  'tenthPercent',
  'twelfthPercent',
  'activeBacklogs',
  'clearedBacklogs',
];

// D54: a spreadsheet would run these cells as formulas (CSV injection).
const FORMULA_START = /^[=+\-@]/;
const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/;

const withoutFormula = (field) =>
  z
    .string()
    .trim()
    .refine((value) => !FORMULA_START.test(value), { error: 'Must not start with =, +, - or @' })
    .pipe(field);

// CSV cells are text: blank means "not given", and only plain decimals become numbers (no hex or exponents).
const toNumber = (value) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  return NUMBER_PATTERN.test(trimmed) ? Number(trimmed) : trimmed;
};
const csvNumber = (field) => z.preprocess(toNumber, field);

const orgNameField = z.string().trim().min(1).max(100);

const rowSchema = z.object({
  name: withoutFormula(nameField),
  email: emailField,
  enrollmentNo: withoutFormula(enrollmentNoField),
  department: orgNameField,
  programme: orgNameField,
  batch: csvNumber(batchField),
  completedSemesters: csvNumber(completedSemestersField),
  cgpa: csvNumber(cgpaField),
  tenthPercent: csvNumber(percentField),
  twelfthPercent: csvNumber(percentField),
  activeBacklogs: csvNumber(backlogsField.default(0)),
  clearedBacklogs: csvNumber(backlogsField.default(0)),
});

const DUPLICATE_KEYS = {
  email: (value) => value.trim().toLowerCase(),
  enrollmentNo: (value) => value.trim().toUpperCase(),
};

const SAVE_CONFLICTS = {
  email: { field: 'email', message: 'An account with this email already exists' },
  userId: { field: 'email', message: 'A profile already exists for this student' },
  enrollmentNo: { field: 'enrollmentNo', message: 'This enrollment number is already used by another student' },
};

function decodeUtf8(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    throw badRequest('The file must be UTF-8 encoded');
  }
}

// csv-parse counts a CRLF inside a quoted field as two lines, so line endings are unified first.
function parseRecords(text) {
  try {
    return parse(text.replace(/\r\n?/g, '\n'), {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      relax_column_count: true,
      info: true,
      raw: true,
    });
  } catch (err) {
    const line = err && Number.isInteger(err.lines) ? err.lines : null;
    throw badRequest(line ? `Malformed CSV near line ${line}` : 'Malformed CSV');
  }
}

// info.lines is the record's last line. A quoted field can span lines, and raw also holds the blank lines skipped before it.
function startLineOf({ raw, info }) {
  const body = raw.replace(/^(?:[ \t]*\n)+/, '').replace(/\n$/, '');
  return info.lines - (body.match(/\n/g) || []).length;
}

function mapHeader(header) {
  const normalized = header.map((cell) => String(cell).trim().toLowerCase());
  const index = Object.fromEntries(COLUMNS.map((column) => [column, normalized.indexOf(column.toLowerCase())]));
  const missing = COLUMNS.filter((column) => index[column] === -1);
  if (missing.length > 0) {
    throw badRequest(
      `Missing required column(s): ${missing.join(', ')}`,
      missing.map((column) => ({ path: column, message: 'Missing column' }))
    );
  }
  return index;
}

const toRow = (record, columnIndex) =>
  Object.fromEntries(COLUMNS.map((column) => [column, record[columnIndex[column]]]));

const failure = (errors) => ({ status: 'failed', errors });

function trackDuplicates(row, line, seen) {
  const errors = [];
  for (const [field, keyOf] of Object.entries(DUPLICATE_KEYS)) {
    const value = row[field];
    if (typeof value !== 'string' || value.trim() === '') continue;
    const key = keyOf(value);
    if (seen[field].has(key)) {
      errors.push({ field, message: `Duplicate ${field}, first used on line ${seen[field].get(key)}` });
    } else {
      seen[field].set(key, line);
    }
  }
  return errors;
}

async function cached(map, key, load) {
  if (!map.has(key)) map.set(key, await load());
  return map.get(key);
}

// D62: names match trimmed and in any letter case. Up to two matches are loaded so an ambiguous name is reported, not guessed.
const nameMatch = (name) => ({ $regex: `^${escapeRegex(name)}$`, $options: 'i' });

const findDepartments = (name, ctx) =>
  cached(ctx.departments, name.toLowerCase(), () =>
    Department.find({ name: nameMatch(name), active: true }).select('_id').limit(2).lean()
  );

const findProgrammes = (departmentId, name, ctx) =>
  cached(ctx.programmes, `${departmentId}:${name.toLowerCase()}`, () =>
    Programme.find({ departmentId, name: nameMatch(name), active: true }).limit(2).lean()
  );

// Only a strict true counts: a scope check left un-awaited is a truthy Promise and must not let a row in.
const isInScope = (programme, ctx) =>
  cached(ctx.scope, String(programme._id), async () => {
    const candidate = {
      departmentId: programme.departmentId,
      categoryId: programme.categoryId,
      programmeId: programme._id,
    };
    return (await canVerifyStudent(ctx.actor, candidate)) === true;
  });

const buildProfile = (userId, row, programme) =>
  new StudentProfile({
    userId,
    enrollmentNo: row.enrollmentNo,
    programmeId: programme._id,
    departmentId: programme.departmentId,
    categoryId: programme.categoryId,
    batch: row.batch,
    completedSemesters: row.completedSemesters,
    cgpa: row.cgpa,
    tenthPercent: row.tenthPercent,
    twelfthPercent: row.twelfthPercent,
    activeBacklogs: row.activeBacklogs,
    clearedBacklogs: row.clearedBacklogs,
    verified: false,
  });

const auditProfileCreated = (profile, actor) =>
  audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.PROFILE_CREATED,
    entityType: 'StudentProfile',
    entityId: profile._id,
    after: profile.toObject(),
    reason: IMPORT_REASON,
  });

async function createStudent(row, programme, actor) {
  const temporaryPassword = generateTempPassword();
  const user = new User({
    name: row.name,
    email: row.email,
    role: 'student',
    active: true,
    passwordHash: await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS),
    departmentId: programme.departmentId,
    categoryId: programme.categoryId,
  });
  await user.save();

  let profile;
  try {
    profile = await buildProfile(user._id, row, programme).save();
  } catch (err) {
    // Without its profile the account's temporary password would never reach anyone.
    await User.deleteOne({ _id: user._id });
    throw err;
  }

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.USER_CREATED,
    entityType: 'User',
    entityId: user._id,
    after: user.toJSON(),
    reason: IMPORT_REASON,
  });
  await auditProfileCreated(profile, actor);
  return { status: 'created', temporaryPassword };
}

// The existing account keeps its name and password; only the profile and the derived ids are added.
async function addProfile(user, row, programme, actor) {
  const profile = await buildProfile(user._id, row, programme).save();
  user.departmentId = programme.departmentId;
  user.categoryId = programme.categoryId;
  await user.save();
  await auditProfileCreated(profile, actor);
  return { status: 'profileAdded' };
}

function saveErrorOf(err) {
  if (err && err.code === 11000) {
    const key = Object.keys(err.keyPattern || err.keyValue || {})[0];
    return SAVE_CONFLICTS[key] || { message: 'A record with the same value already exists' };
  }
  // Only the error name is logged: messages can carry row values.
  logger.error('Student import: a row could not be saved', err && err.name);
  return { message: 'This row could not be saved' };
}

async function saveRow(row, ctx) {
  const departments = await findDepartments(row.department, ctx);
  if (departments.length === 0) return failure([{ field: 'department', message: 'Unknown or inactive department' }]);
  if (departments.length > 1) return failure([{ field: 'department', message: 'Department name is ambiguous' }]);
  const programmes = await findProgrammes(departments[0]._id, row.programme, ctx);
  if (programmes.length === 0) {
    return failure([{ field: 'programme', message: 'Unknown or inactive programme in this department' }]);
  }
  if (programmes.length > 1) return failure([{ field: 'programme', message: 'Programme name is ambiguous' }]);
  const [programme] = programmes;
  if (!(await isInScope(programme, ctx))) return failure([{ field: 'programme', message: 'Outside your scope' }]);
  if (row.completedSemesters > programme.durationSemesters) {
    const message = `Cannot be more than the programme duration of ${programme.durationSemesters} semesters`;
    return failure([{ field: 'completedSemesters', message }]);
  }

  const user = await User.findOne({ email: row.email });
  if (user && user.role !== 'student') {
    return failure([{ field: 'email', message: 'This email belongs to a non-student account' }]);
  }
  if (user && (await StudentProfile.exists({ userId: user._id }))) {
    return { status: 'skipped', reason: 'A profile already exists for this student' };
  }
  if (await StudentProfile.exists({ enrollmentNo: row.enrollmentNo })) {
    return failure([{ field: 'enrollmentNo', message: SAVE_CONFLICTS.enrollmentNo.message }]);
  }
  return user ? addProfile(user, row, programme, ctx.actor) : createStudent(row, programme, ctx.actor);
}

async function processRow(rawRow, line, ctx) {
  const duplicateErrors = trackDuplicates(rawRow, line, ctx.seen);
  const parsed = rowSchema.safeParse(rawRow);
  const fieldErrors = parsed.success
    ? []
    : parsed.error.issues.map((issue) => ({ field: issue.path[0], message: issue.message }));
  if (fieldErrors.length > 0 || duplicateErrors.length > 0) return failure([...fieldErrors, ...duplicateErrors]);

  try {
    return { ...(await saveRow(parsed.data, ctx)), email: parsed.data.email };
  } catch (err) {
    return failure([saveErrorOf(err)]);
  }
}

const withLine = (line, { field, message }) => (field ? { line, field, message } : { line, message });

// D54: valid rows are saved even when others fail; rows run one after another so duplicates resolve in file order.
async function importStudents(buffer, actor) {
  const records = parseRecords(decodeUtf8(buffer));
  if (records.length === 0) throw badRequest('The file is empty');
  const [header, ...dataRecords] = records;
  const columnIndex = mapHeader(header.record);
  if (dataRecords.length === 0) throw badRequest('The file has no data rows');
  if (dataRecords.length > MAX_DATA_ROWS) {
    throw badRequest(`The file has more than ${MAX_DATA_ROWS} data rows`);
  }

  const ctx = {
    actor,
    departments: new Map(),
    programmes: new Map(),
    scope: new Map(),
    seen: { email: new Map(), enrollmentNo: new Map() },
  };
  const imported = [];
  const skipped = [];
  const errors = [];
  let created = 0;
  let profilesAdded = 0;
  let failed = 0;

  for (const entry of dataRecords) {
    const line = startLineOf(entry);
    const outcome = await processRow(toRow(entry.record, columnIndex), line, ctx);
    if (outcome.status === 'failed') {
      failed += 1;
      errors.push(...outcome.errors.map((error) => withLine(line, error)));
    } else if (outcome.status === 'skipped') {
      skipped.push({ line, email: outcome.email, reason: outcome.reason });
    } else if (outcome.status === 'created') {
      created += 1;
      imported.push({ line, email: outcome.email, accountCreated: true, temporaryPassword: outcome.temporaryPassword });
    } else {
      profilesAdded += 1;
      imported.push({ line, email: outcome.email, accountCreated: false });
    }
  }

  return {
    summary: { totalRows: dataRecords.length, created, profilesAdded, skipped: skipped.length, failed },
    imported,
    skipped,
    errors: errors.sort((a, b) => a.line - b.line),
  };
}

module.exports = { importStudents, MAX_DATA_ROWS };
