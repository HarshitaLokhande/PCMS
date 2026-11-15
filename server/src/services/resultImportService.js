// Day 6: CSV import of Shortlisted / InRound / Rejected (D172, APP-6).
const { parse } = require('csv-parse/sync');
const Application = require('../models/Application');
const { closeIfExpired } = require('./driveLifecycleService');
const { changeStatus } = require('./applicationResultService');
const {
  loadDriveViewer,
  canViewDrive,
  hiddenDriveError,
} = require('./driveAccess');
const { findActiveAssignment, hasFunction } = require('./scopeService');
const { AppError, badRequest, conflict, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const MAX_DATA_ROWS = 200;
const ALLOWED_STATUSES = new Set(['Shortlisted', 'InRound', 'Rejected']);
const FORMULA_START = /^[=+\-@]/;
const NOT_FOUND_ROW = 'No application found for this enrollment number on this drive';
const SAVE_FAILED = 'This row could not be saved';
const REQUIRED_COLUMNS = ['enrollmentNo', 'status'];
const OPTIONAL_COLUMNS = ['note'];
const KNOWN_COLUMNS = new Set([...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS]);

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
  const normalized = header.map((cell) => String(cell).trim());
  const lower = normalized.map((cell) => cell.toLowerCase());
  const knownLower = new Set([...KNOWN_COLUMNS].map((column) => column.toLowerCase()));
  const unknown = normalized.filter((cell, index) => cell !== '' && !knownLower.has(lower[index]));
  if (unknown.length > 0) {
    throw badRequest(
      `Unexpected column(s): ${unknown.join(', ')}`,
      unknown.map((column) => ({ path: column, message: 'Unexpected column' }))
    );
  }
  const columnIndex = {};
  for (const column of KNOWN_COLUMNS) {
    columnIndex[column] = lower.indexOf(column.toLowerCase());
  }
  const missing = REQUIRED_COLUMNS.filter((column) => columnIndex[column] === -1);
  if (missing.length > 0) {
    throw badRequest(
      `Missing required column(s): ${missing.join(', ')}`,
      missing.map((column) => ({ path: column, message: 'Missing column' }))
    );
  }
  return columnIndex;
}

function cellAt(record, columnIndex, column) {
  const i = columnIndex[column];
  if (i === undefined || i < 0) return '';
  const value = record[i];
  return value == null ? '' : String(value);
}

function validateEnrollmentNo(raw) {
  const enrollmentNo = raw.trim();
  if (enrollmentNo === '') return { error: 'Enrollment number is required' };
  if (enrollmentNo.length < 1 || enrollmentNo.length > 50) {
    return { error: 'Enrollment number must be 1 to 50 characters' };
  }
  if (FORMULA_START.test(enrollmentNo)) {
    return { error: 'Must not start with =, +, - or @' };
  }
  return { enrollmentNo };
}

function validateStatus(raw) {
  const status = raw.trim();
  if (status === 'Selected') {
    return { error: 'Use the select action for Selected, it needs an offer type' };
  }
  if (!ALLOWED_STATUSES.has(status)) {
    return { error: 'Status must be Shortlisted, InRound or Rejected' };
  }
  return { status };
}

function validateNote(raw, noteColumnPresent) {
  if (!noteColumnPresent) return { note: undefined };
  const note = raw.trim();
  if (note === '') return { note: undefined };
  if (FORMULA_START.test(note)) {
    return { error: 'Must not start with =, +, - or @' };
  }
  if (note.length < 5 || note.length > 500) {
    return { error: 'Note must be between 5 and 500 characters' };
  }
  return { note };
}

function mapChangeError(err) {
  if (err instanceof AppError) {
    if (err.statusCode === 403 || err.statusCode === 404) return NOT_FOUND_ROW;
    if (err.statusCode === 409) return err.message;
  }
  logger.error('Result import: a row could not be saved', err && err.name);
  return SAVE_FAILED;
}

// Access matches other drive routes (D27, D87, D136). requireAssignment is not used on drive
// routes and its PO message differs from hiddenDriveError, so the checks live here.
async function assertCanImport(user, driveId, now) {
  if (!user) throw forbidden('You do not have permission to do this');

  if (user.role === 'coordinator') {
    const assignment = await findActiveAssignment(user.id, driveId);
    if (!assignment || !hasFunction(assignment, ['results_status'])) {
      throw forbidden('You are not assigned to this drive for this task');
    }
    const drive = await closeIfExpired(driveId, now);
    if (!drive) throw forbidden('You are not assigned to this drive for this task');
    return drive;
  }

  if (user.role === 'admin') {
    const drive = await closeIfExpired(driveId, now);
    if (!drive) throw notFound('Drive not found');
    return drive;
  }

  if (user.role === 'po') {
    const drive = await closeIfExpired(driveId, now);
    const viewer = await loadDriveViewer(user);
    if (!drive || canViewDrive(viewer, drive) !== true) throw hiddenDriveError(user, drive);
    return drive;
  }

  throw forbidden('You do not have permission to do this');
}

async function importResults({ user, driveId, file, now = new Date() }) {
  const drive = await assertCanImport(user, driveId, now);
  if (drive.status === 'Completed') {
    throw conflict('A completed drive cannot be changed');
  }

  const buffer = file && file.buffer;
  if (!buffer) throw badRequest('Attach a CSV file in the field "file"', [{ path: 'file', message: 'Attach a CSV file in the field "file"' }]);

  const records = parseRecords(decodeUtf8(buffer));
  if (records.length === 0) throw badRequest('The file is empty');
  const [header, ...dataRecords] = records;
  const columnIndex = mapHeader(header.record);
  const noteColumnPresent = columnIndex.note >= 0;
  if (dataRecords.length === 0) throw badRequest('The file has no data rows');
  if (dataRecords.length > MAX_DATA_ROWS) {
    throw badRequest(`The file has more than ${MAX_DATA_ROWS} data rows`);
  }

  const keys = [];
  for (const entry of dataRecords) {
    const raw = cellAt(entry.record, columnIndex, 'enrollmentNo').trim().toUpperCase();
    if (raw) keys.push(raw);
  }
  const uniqueKeys = [...new Set(keys)];
  const applications = uniqueKeys.length
    ? await Application.find({
        driveId: drive._id,
        'profileSnapshot.enrollmentNo': { $in: uniqueKeys },
      }).lean()
    : [];
  const byEnrollment = new Map(
    applications.map((application) => [String(application.profileSnapshot.enrollmentNo).toUpperCase(), application])
  );

  const seen = new Map();
  const errors = [];
  let succeeded = 0;
  let failed = 0;

  for (const entry of dataRecords) {
    const line = startLineOf(entry);
    const rawEnrollment = cellAt(entry.record, columnIndex, 'enrollmentNo');
    const rawStatus = cellAt(entry.record, columnIndex, 'status');
    const rawNote = cellAt(entry.record, columnIndex, 'note');
    const displayEnrollment = rawEnrollment.trim();

    const enroll = validateEnrollmentNo(rawEnrollment);
    if (enroll.error) {
      failed += 1;
      errors.push({ line, enrollmentNo: displayEnrollment, message: enroll.error });
      continue;
    }

    const key = enroll.enrollmentNo.toUpperCase();
    if (seen.has(key)) {
      failed += 1;
      errors.push({ line, enrollmentNo: displayEnrollment, message: 'Duplicate enrollment number in this file' });
      continue;
    }
    seen.set(key, line);

    const statusResult = validateStatus(rawStatus);
    if (statusResult.error) {
      failed += 1;
      errors.push({ line, enrollmentNo: displayEnrollment, message: statusResult.error });
      continue;
    }

    const noteResult = validateNote(rawNote, noteColumnPresent);
    if (noteResult.error) {
      failed += 1;
      errors.push({ line, enrollmentNo: displayEnrollment, message: noteResult.error });
      continue;
    }

    const application = byEnrollment.get(key);
    if (!application) {
      failed += 1;
      errors.push({ line, enrollmentNo: displayEnrollment, message: NOT_FOUND_ROW });
      continue;
    }

    try {
      await changeStatus({
        user,
        applicationId: application._id,
        status: statusResult.status,
        note: noteResult.note,
        now,
      });
      succeeded += 1;
    } catch (err) {
      failed += 1;
      errors.push({ line, enrollmentNo: displayEnrollment, message: mapChangeError(err) });
    }
  }

  return {
    total: dataRecords.length,
    succeeded,
    failed,
    errors,
  };
}

module.exports = { importResults, MAX_DATA_ROWS };
