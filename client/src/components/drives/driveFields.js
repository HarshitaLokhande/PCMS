import { ApiError, errorMessage } from '../../api/client.js'
import { istInputToIso, toIstInputValue } from '../../utils/dates.js'

// Friendly checks that mirror server/src/routes/driveSchemas.js and services/driveService.js (D81, D82).
// The server stays the authority.
export const MAX_TARGETS = 20
export const MAX_SKILLS = 30
export const MAX_SKILL_LENGTH = 50
export const TEXT_MAX = 100
export const INSTRUCTION_MAX = { dressCode: 200, venue: 200, notes: 2000 }

export const DATE_FIELDS = ['registrationOpensAt', 'registrationClosesAt', 'driveDate']
const INSTRUCTION_FIELDS = ['dressCode', 'venue', 'notes']
const CRITERIA_FIELDS = ['minCgpa', 'minTenth', 'minTwelfth', 'maxActiveBacklogs']
const TOP_FIELDS = [
  'companyId',
  'sessionId',
  'level',
  'ownerDepartmentId',
  'roleTitle',
  'location',
  'packageLpa',
  'requiredSkills',
  'isDream',
  'targets',
]

// D82: these cannot change while criteriaLocked is true.
export const LOCKED_FIELDS = [
  'companyId',
  'sessionId',
  'level',
  'ownerDepartmentId',
  'isDream',
  'targets',
  'registrationOpensAt',
  'registrationClosesAt',
]

const NUMBER_RULES = {
  packageLpa: { min: 0, max: 500 },
  minCgpa: { min: 0, max: 10 },
  minTenth: { min: 0, max: 100 },
  minTwelfth: { min: 0, max: 100 },
  maxActiveBacklogs: { min: 0, max: 50, whole: true },
}

const DAY_MS = 24 * 60 * 60 * 1000
const WHOLE_PATTERN = /^\d+$/
const TWO_DECIMALS_PATTERN = /^\d+(\.\d{1,2})?$/

export const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase()
const toText = (value) => (value === null || value === undefined ? '' : String(value))

let lastRowKey = 0
const rowKey = () => {
  lastRowKey += 1
  return `target-${lastRowKey}`
}

export const emptyTargetRow = () => ({
  key: rowKey(),
  programmeId: '',
  yearOfPassing: '',
  minCgpa: '',
  minTenth: '',
  minTwelfth: '',
  maxActiveBacklogs: '',
})

// D81: the active session with the latest start date (startDate values are full ISO texts from the server).
export function defaultSessionId(sessions) {
  const startOf = (session) => Date.parse(session.startDate) || 0
  const latest = sessions
    .filter((session) => session.active)
    .reduce((best, session) => (!best || startOf(session) > startOf(best) ? session : best), null)
  return latest ? String(latest._id) : ''
}

export function initialValues(drive, { user, sessionId }) {
  const dates = drive?.dates ?? {}
  const instructions = drive?.instructions ?? {}
  return {
    companyId: toText(drive?.companyId),
    sessionId: drive ? toText(drive.sessionId) : sessionId,
    level: drive?.level ?? (user.role === 'po' ? 'department' : 'university'),
    ownerDepartmentId: drive ? toText(drive.ownerDepartmentId) : user.role === 'po' ? toText(user.departmentId) : '',
    roleTitle: drive?.roleTitle ?? '',
    location: drive?.location ?? '',
    packageLpa: toText(drive?.packageLpa),
    requiredSkills: [...(drive?.requiredSkills ?? [])],
    isDream: Boolean(drive?.isDream),
    registrationOpensAt: toIstInputValue(dates.registrationOpensAt),
    registrationClosesAt: toIstInputValue(dates.registrationClosesAt),
    driveDate: toIstInputValue(dates.driveDate),
    dressCode: instructions.dressCode ?? '',
    venue: instructions.venue ?? '',
    notes: instructions.notes ?? '',
    targets: (drive?.targets ?? []).map((target) => ({
      key: rowKey(),
      programmeId: toText(target.programmeId),
      yearOfPassing: toText(target.yearOfPassing),
      ...Object.fromEntries(CRITERIA_FIELDS.map((field) => [field, toText(target[field])])),
    })),
  }
}

// Returns {} for an empty optional value, { value } for a valid number, or { error }.
function parseNumber(text, { min, max, whole }) {
  const value = text.trim()
  if (!value) return {}
  const message = whole
    ? `Enter a whole number from ${min} to ${max}.`
    : `Enter a number from ${min} to ${max} with at most 2 decimals.`
  if (!(whole ? WHOLE_PATTERN : TWO_DECIMALS_PATTERN).test(value)) return { error: message }
  const number = Number(value)
  if (number < min || number > max) return { error: message }
  return { value: number }
}

// Unchanged date text keeps the stored value, so stored seconds are not lost to the minute-only input.
function dateIso(values, field, drive) {
  const stored = drive?.dates?.[field]
  if (stored && values[field] === toIstInputValue(stored)) return stored
  return istInputToIso(values[field])
}

// Only full ISO texts with an explicit offset or Z reach Date.parse (D98).
function checkDateOrder(isos, errors, policyDays) {
  const opens = isos.registrationOpensAt ? Date.parse(isos.registrationOpensAt) : null
  let closes = isos.registrationClosesAt ? Date.parse(isos.registrationClosesAt) : null
  const usesDefault = closes === null && opens !== null && typeof policyDays === 'number'
  if (usesDefault) closes = opens + policyDays * DAY_MS
  const drive = isos.driveDate ? Date.parse(isos.driveDate) : null

  if (!usesDefault && opens !== null && closes !== null && closes <= opens) {
    errors['dates.registrationClosesAt'] ??= 'Registration must close after it opens.'
  }
  if (closes !== null && drive !== null && drive < closes) {
    errors['dates.driveDate'] ??= usesDefault
      ? `The drive date must not be before registration closes (by default ${policyDays} days after it opens).`
      : 'The drive date must not be before registration closes.'
  }
}

/**
 * Checks the form and builds the full drive value. Error keys are server paths without 'body.',
 * for example 'companyId', 'dates.driveDate' or 'targets.1.programmeId'.
 * ctx: { mode, user, drive, editable(field), programmesById, batches, policyDays }
 */
export function buildDrive(values, ctx) {
  const { mode, user, drive, editable, programmesById, batches, policyDays } = ctx
  const errors = {}
  const isAdmin = user.role === 'admin'

  if (!values.companyId) errors.companyId = 'Choose a company.'
  if (!values.sessionId) errors.sessionId = 'Choose a session.'

  const level = isAdmin ? values.level : 'department'
  if (!['university', 'department'].includes(level)) errors.level = 'Choose the level.'
  const ownerDepartmentId = isAdmin ? values.ownerDepartmentId : toText(user.departmentId)
  if (level === 'department' && !ownerDepartmentId) {
    errors.ownerDepartmentId = isAdmin
      ? 'Choose the owner department.'
      : 'Your account has no department. Ask the admin to set it.'
  }

  const roleTitle = values.roleTitle.trim()
  const location = values.location.trim()
  if (roleTitle.length > TEXT_MAX) errors.roleTitle = `Use at most ${TEXT_MAX} characters.`
  if (location.length > TEXT_MAX) errors.location = `Use at most ${TEXT_MAX} characters.`

  const packageResult = parseNumber(values.packageLpa, NUMBER_RULES.packageLpa)
  if (packageResult.error) errors.packageLpa = packageResult.error
  else if (mode === 'edit' && packageResult.value === undefined && drive?.packageLpa != null) {
    errors.packageLpa = 'A saved package cannot be removed. Enter a value.'
  }

  if (values.requiredSkills.length > MAX_SKILLS) errors.requiredSkills = `Add at most ${MAX_SKILLS} skills.`

  const isos = {}
  for (const field of DATE_FIELDS) {
    if (!editable(field)) {
      isos[field] = drive?.dates?.[field] ?? ''
      continue
    }
    const key = `dates.${field}`
    if (!values[field].trim()) {
      if (field === 'registrationOpensAt') errors[key] = 'Enter when registration opens.'
      else if (field === 'driveDate') errors[key] = 'Enter the drive date.'
      else if (mode === 'edit') errors[key] = 'Enter when registration closes.'
      isos[field] = ''
      continue
    }
    isos[field] = dateIso(values, field, drive)
    if (!isos[field]) errors[key] = 'Enter a valid date and time.'
  }
  checkDateOrder(isos, errors, policyDays)

  const instructions = {}
  for (const field of INSTRUCTION_FIELDS) {
    instructions[field] = values[field].trim()
    if (instructions[field].length > INSTRUCTION_MAX[field]) {
      errors[`instructions.${field}`] = `Use at most ${INSTRUCTION_MAX[field]} characters.`
    }
  }

  const targets = []
  if (editable('targets')) {
    if (values.targets.length > MAX_TARGETS) errors.targets = `Add at most ${MAX_TARGETS} targets.`
    const seenPairs = new Map()
    values.targets.forEach((row, index) => {
      const path = `targets.${index}`
      const target = { programmeId: row.programmeId, yearOfPassing: Number(row.yearOfPassing) }

      const programme = programmesById.get(row.programmeId)
      if (!row.programmeId) {
        errors[`${path}.programmeId`] = 'Choose a programme.'
      } else if (programme && level === 'department' && !sameId(programme.departmentId, ownerDepartmentId)) {
        errors[`${path}.programmeId`] = 'This programme is not in the owner department.'
      } else if (programme && user.role === 'po' && user.categoryId && !sameId(programme.categoryId, user.categoryId)) {
        errors[`${path}.programmeId`] = 'You can only target programmes of your category.'
      }

      if (!row.yearOfPassing) errors[`${path}.yearOfPassing`] = 'Choose the year of passing.'
      else if (!batches.includes(target.yearOfPassing)) {
        errors[`${path}.yearOfPassing`] = "Choose one of the session's batches."
      }

      for (const field of CRITERIA_FIELDS) {
        const result = parseNumber(row[field], NUMBER_RULES[field])
        if (result.error) errors[`${path}.${field}`] = result.error
        else if (result.value !== undefined) target[field] = result.value
      }

      if (row.programmeId && row.yearOfPassing) {
        const pair = `${row.programmeId.toLowerCase()}:${row.yearOfPassing}`
        if (seenPairs.has(pair)) {
          errors[path] = `Target ${seenPairs.get(pair) + 1} already has this programme and year of passing.`
        } else {
          seenPairs.set(pair, index)
        }
      }
      targets.push(target)
    })
  }

  const parsed = {
    companyId: values.companyId,
    sessionId: values.sessionId,
    level,
    ownerDepartmentId,
    roleTitle,
    location,
    packageLpa: packageResult.value,
    requiredSkills: values.requiredSkills,
    isDream: isAdmin && values.isDream,
    dates: isos,
    instructions,
    targets,
  }
  return { errors, parsed }
}

// Only the fields that apply; empty optionals are left out and the server fills the defaults (D81).
export function createBody(parsed, { user }) {
  const { registrationOpensAt, registrationClosesAt, driveDate } = parsed.dates
  const body = {
    companyId: parsed.companyId,
    sessionId: parsed.sessionId,
    level: parsed.level,
    dates: { registrationOpensAt, driveDate },
  }
  if (registrationClosesAt) body.dates.registrationClosesAt = registrationClosesAt
  if (user.role === 'admin' && parsed.level === 'department') body.ownerDepartmentId = parsed.ownerDepartmentId
  if (parsed.roleTitle) body.roleTitle = parsed.roleTitle
  if (parsed.location) body.location = parsed.location
  if (parsed.packageLpa !== undefined) body.packageLpa = parsed.packageLpa
  if (parsed.requiredSkills.length > 0) body.requiredSkills = parsed.requiredSkills
  if (user.role === 'admin' && parsed.isDream) body.isDream = true
  const instructions = Object.fromEntries(Object.entries(parsed.instructions).filter(([, text]) => text))
  if (Object.keys(instructions).length > 0) body.instructions = instructions
  if (parsed.targets.length > 0) body.targets = parsed.targets
  return body
}

const targetsKey = (targets = []) =>
  JSON.stringify(
    targets.map((target) => [
      String(target.programmeId).toLowerCase(),
      target.yearOfPassing,
      ...CRITERIA_FIELDS.map((field) => target[field] ?? null),
    ])
  )

const listKey = (values) => JSON.stringify(values ?? [])

// D66, D92: only what differs from the loaded drive; dates and instructions carry only their changed keys.
export function changedFields(parsed, values, { drive, user, editable }) {
  const changes = {}
  for (const field of ['companyId', 'sessionId']) {
    if (editable(field) && !sameId(parsed[field], drive[field])) changes[field] = parsed[field]
  }
  if (user.role === 'admin') {
    if (editable('level') && parsed.level !== drive.level) changes.level = parsed.level
    if (
      editable('ownerDepartmentId') &&
      parsed.level === 'department' &&
      !sameId(parsed.ownerDepartmentId, drive.ownerDepartmentId)
    ) {
      changes.ownerDepartmentId = parsed.ownerDepartmentId
    }
    if (editable('isDream') && parsed.isDream !== Boolean(drive.isDream)) changes.isDream = parsed.isDream
  }
  for (const field of ['roleTitle', 'location']) {
    if (parsed[field] !== (drive[field] ?? '')) changes[field] = parsed[field]
  }
  if (parsed.packageLpa !== undefined && parsed.packageLpa !== drive.packageLpa) changes.packageLpa = parsed.packageLpa
  if (listKey(parsed.requiredSkills) !== listKey(drive.requiredSkills)) changes.requiredSkills = parsed.requiredSkills

  const dates = {}
  for (const field of DATE_FIELDS) {
    if (editable(field) && parsed.dates[field] && values[field] !== toIstInputValue(drive.dates?.[field])) {
      dates[field] = parsed.dates[field]
    }
  }
  if (Object.keys(dates).length > 0) changes.dates = dates

  const instructions = {}
  for (const field of INSTRUCTION_FIELDS) {
    if (parsed.instructions[field] !== (drive.instructions?.[field] ?? '')) instructions[field] = parsed.instructions[field]
  }
  if (Object.keys(instructions).length > 0) changes.instructions = instructions

  if (editable('targets') && targetsKey(parsed.targets) !== targetsKey(drive.targets)) changes.targets = parsed.targets
  return changes
}

// Server paths look like 'body.packageLpa', 'body.dates.driveDate' or 'body.targets.1.programmeId'.
// fieldErrors keeps only the last part, so the full path is read here (D105). A simple path goes under its
// input; a nested path goes to the summary and also next to its input or target row. A 409 goes to the summary.
export function serverErrors(error) {
  const fields = {}
  const items = []
  const details = error instanceof ApiError && Array.isArray(error.details) ? error.details : []
  for (const item of details) {
    if (!item || typeof item.message !== 'string' || !item.message) continue
    const parts = typeof item.path === 'string' && item.path ? item.path.split('.') : []
    if (parts[0] === 'body') parts.shift()
    const path = parts.join('.')
    const simple = parts.length === 1 && TOP_FIELDS.includes(parts[0])
    if (simple && error.status !== 409) {
      fields[path] ??= item.message
      continue
    }
    items.push({ path, message: item.message })
    if (error.status === 409) continue
    const [section, key] = parts
    if (section === 'targets' && /^\d+$/.test(key ?? '')) fields[path] ??= item.message
    if ((section === 'dates' && DATE_FIELDS.includes(key)) || (section === 'instructions' && INSTRUCTION_FIELDS.includes(key))) {
      if (parts.length === 2) fields[path] ??= item.message
    }
  }
  const showSummary = items.length > 0 || Object.keys(fields).length === 0
  return { fields, summary: showSummary ? { message: errorMessage(error), items } : null }
}
