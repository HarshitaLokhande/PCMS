// Resume parse, skills confirm and job match (RES-1 to RES-4, D253 to D255).
// Never cached (AGENTS rule 16). Never affects eligibility (RES-4).

const StudentProfile = require('../models/StudentProfile');
const { loadEvaluableDrive } = require('./applicationService');
const { parseResumePdf } = require('../utils/resumeParser');
const { canonicalSkill, canonicalKey, detectSkills } = require('../utils/skillsDictionary');
const { cleanLine, looksLikeMarkup } = require('../utils/plainText');
const { badRequest, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const PDF_MIME = 'application/pdf';
const NO_PROFILE = 'Create your profile first';
const PLAIN_TEXT_ONLY = 'Use plain text only';
const NO_TEXT_MESSAGE = 'No readable text found. Upload a PDF that is not a scan';
const UNREADABLE_MESSAGE = 'Could not read this PDF';
const ONLY_PDF = 'Only PDF files are accepted';

function assertStudent(user) {
  if (!user || user.role !== 'student') {
    throw forbidden('You do not have permission to do this');
  }
}

async function loadOwnProfile(userId) {
  const profile = await StudentProfile.findOne({ userId });
  if (!profile) throw notFound(NO_PROFILE);
  return profile;
}

function resumeMeta(resume) {
  if (!resume || resume.parsedAt == null || resume.text == null || resume.text === '') {
    return null;
  }
  return {
    parsedAt: resume.parsedAt,
    textLength: String(resume.text).length,
  };
}

function mapParseFailure(err) {
  const name = err && err.name ? err.name : 'UNREADABLE';
  if (name === 'NOT_PDF') {
    throw badRequest(ONLY_PDF, [{ path: 'file', message: ONLY_PDF }]);
  }
  if (name === 'NO_TEXT') {
    throw badRequest(NO_TEXT_MESSAGE, [{ path: 'file', message: NO_TEXT_MESSAGE }]);
  }
  logger.error(name);
  throw badRequest(UNREADABLE_MESSAGE, [{ path: 'file', message: UNREADABLE_MESSAGE }]);
}

async function uploadResume({ user, file, now = new Date() }) {
  assertStudent(user);

  if (!file) {
    throw badRequest('Attach a PDF file in the field file', [
      { path: 'file', message: 'Attach a PDF file in the field file' },
    ]);
  }

  const mimeType = String(file.mimetype || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (mimeType !== PDF_MIME) {
    throw badRequest(ONLY_PDF, [{ path: 'file', message: ONLY_PDF }]);
  }

  let parsed;
  try {
    parsed = await parseResumePdf(file.buffer);
  } catch (err) {
    mapParseFailure(err);
  }

  const profile = await loadOwnProfile(user.id);
  profile.resume = { text: parsed.text, parsedAt: now };
  await profile.save();

  return {
    parsedAt: now,
    textLength: parsed.text.length,
    suggestedSkills: detectSkills(parsed.text),
  };
}

async function getResume({ user }) {
  assertStudent(user);
  const profile = await loadOwnProfile(user.id);
  return {
    skills: profile.skills || [],
    resume: resumeMeta(profile.resume),
  };
}

function cleanConfirmedSkills(rawSkills) {
  const cleaned = [];
  const seen = new Set();

  for (const raw of rawSkills) {
    const line = cleanLine(raw);
    if (looksLikeMarkup(line)) {
      throw badRequest(PLAIN_TEXT_ONLY, [{ path: 'body.skills', message: PLAIN_TEXT_ONLY }]);
    }
    if (line.length < 1 || line.length > 50) {
      throw badRequest('Validation failed', [
        { path: 'body.skills', message: 'Each skill must be between 1 and 50 characters' },
      ]);
    }
    const skill = canonicalSkill(line);
    const key = skill.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(skill);
  }

  return cleaned;
}

async function confirmSkills({ user, body }) {
  assertStudent(user);
  const profile = await loadOwnProfile(user.id);
  profile.skills = cleanConfirmedSkills(body.skills);
  await profile.save();
  return { skills: profile.skills };
}

async function deleteResume({ user }) {
  assertStudent(user);
  const profile = await loadOwnProfile(user.id);
  profile.resume = undefined;
  await profile.save();
  return { deleted: true };
}

function roundOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

async function matchDrive({ user, driveId, now = new Date() }) {
  assertStudent(user);
  const profile = await loadOwnProfile(user.id);
  const drive = await loadEvaluableDrive(driveId, user, now);

  const required = Array.isArray(drive.requiredSkills) ? [...drive.requiredSkills] : [];
  if (required.length === 0) {
    return {
      driveId: drive._id,
      required: [],
      matched: [],
      missing: [],
      matchPercent: null,
    };
  }

  const profileKeys = new Set((profile.skills || []).map((skill) => canonicalKey(skill)));
  const matched = [];
  const missing = [];

  for (const skill of required) {
    const key = canonicalKey(skill);
    const canonical = canonicalSkill(skill);
    if (profileKeys.has(key)) matched.push(canonical);
    else missing.push(canonical);
  }

  return {
    driveId: drive._id,
    required,
    matched,
    missing,
    matchPercent: roundOneDecimal((matched.length / required.length) * 100),
  };
}

module.exports = {
  uploadResume,
  getResume,
  confirmSkills,
  deleteResume,
  matchDrive,
};
