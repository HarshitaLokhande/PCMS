import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { isHttpUrl } from '../../utils/urls.js'

// Friendly checks that mirror server/src/routes/studentSchemas.js. The server stays the authority.
export const MAX_SKILLS = 30
export const MAX_SKILL_LENGTH = 50
export const MAX_PROJECTS = 10
export const MAX_LINKS = 10
const MAX_URL_LENGTH = 300
const MAX_PROJECT_TITLE = 100
const MAX_PROJECT_DESCRIPTION = 500
const MAX_SEMESTERS = 20
const ENROLLMENT_PATTERN = /^[A-Za-z0-9/_.-]+$/
const WHOLE_PATTERN = /^\d+$/
const TWO_DECIMALS_PATTERN = /^\d+(\.\d{1,2})?$/

// D51: a change to any of these marks a verified profile as not verified.
export const VERIFICATION_FIELDS = [
  'enrollmentNo',
  'programmeId',
  'batch',
  'completedSemesters',
  'cgpa',
  'tenthPercent',
  'twelfthPercent',
  'activeBacklogs',
  'clearedBacklogs',
]

const FORM_FIELDS = ['name', ...VERIFICATION_FIELDS, 'skills', 'projects', 'links']

let lastRowKey = 0
const rowKey = () => {
  lastRowKey += 1
  return lastRowKey
}

export const emptyProjectRow = () => ({ key: rowKey(), title: '', description: '', link: '' })
export const emptyLinkRow = () => ({ key: rowKey(), url: '' })

const toText = (value) => (value === null || value === undefined ? '' : String(value))

export const currentProgrammeId = (profile) => toText(profile?.programme?.id)

export function initialValues(profile) {
  return {
    name: profile?.name ?? '',
    enrollmentNo: profile?.enrollmentNo ?? '',
    programmeId: currentProgrammeId(profile),
    batch: toText(profile?.batch),
    completedSemesters: toText(profile?.completedSemesters),
    cgpa: toText(profile?.cgpa),
    tenthPercent: toText(profile?.tenthPercent),
    twelfthPercent: toText(profile?.twelfthPercent),
    activeBacklogs: profile ? toText(profile.activeBacklogs) : '0',
    clearedBacklogs: profile ? toText(profile.clearedBacklogs) : '0',
    skills: [...(profile?.skills ?? [])],
    projects: (profile?.projects ?? []).map((project) => ({
      key: rowKey(),
      title: project.title ?? '',
      description: project.description ?? '',
      link: project.link ?? '',
    })),
    links: (profile?.links ?? []).map((url) => ({ key: rowKey(), url })),
  }
}

// Adds each text as a skill. Returns the new list, the texts that were refused and why.
export function addSkills(skills, texts) {
  let next = skills
  const rejected = []
  let error = ''
  for (const raw of texts) {
    const skill = raw.trim()
    if (!skill) continue
    if (skill.length > MAX_SKILL_LENGTH) {
      error = `Each skill can be at most ${MAX_SKILL_LENGTH} characters.`
    } else if (next.some((existing) => existing.toLowerCase() === skill.toLowerCase())) {
      error = `"${skill}" is already in your list.`
    } else if (next.length >= MAX_SKILLS) {
      error = `You can add at most ${MAX_SKILLS} skills.`
    } else {
      next = [...next, skill]
      continue
    }
    rejected.push(skill)
  }
  return { skills: next, rejected, error }
}

function numberRules(maxSemesters) {
  return {
    batch: { min: 2000, max: 2100, whole: true },
    completedSemesters: { min: 0, max: maxSemesters, whole: true },
    cgpa: { min: 0, max: 10 },
    tenthPercent: { min: 0, max: 100 },
    twelfthPercent: { min: 0, max: 100 },
    activeBacklogs: { min: 0, max: 50, whole: true },
    clearedBacklogs: { min: 0, max: 50, whole: true },
  }
}

function parseNumber(text, { min, max, whole }) {
  const value = text.trim()
  const message = whole
    ? `Enter a whole number from ${min} to ${max}.`
    : `Enter a number from ${min} to ${max} with at most 2 decimals.`
  if (!(whole ? WHOLE_PATTERN : TWO_DECIMALS_PATTERN).test(value)) return { error: message }
  const number = Number(value)
  if (number < min || number > max) return { error: message }
  return { value: number }
}

function linkError(url) {
  if (url.length > MAX_URL_LENGTH) return `At most ${MAX_URL_LENGTH} characters.`
  if (!isHttpUrl(url)) return 'Must start with http:// or https://.'
  return ''
}

// Returns { errors, body }. Error keys are field names or nested paths such as projects.0.title.
// programme is the selected programme record, or null when its duration is unknown.
export function buildProfileBody(values, { mode, programme }) {
  const errors = {}
  const body = {}

  if (mode === 'edit') {
    const name = values.name.trim()
    if (name.length < 2 || name.length > 100) errors.name = 'Enter 2 to 100 characters.'
    body.name = name
  }

  const enrollmentNo = values.enrollmentNo.trim()
  if (enrollmentNo.length < 3 || enrollmentNo.length > 40) {
    errors.enrollmentNo = 'Enter 3 to 40 characters.'
  } else if (!ENROLLMENT_PATTERN.test(enrollmentNo)) {
    errors.enrollmentNo = 'Use only letters, digits and / _ - .'
  }
  body.enrollmentNo = enrollmentNo.toUpperCase()

  if (!values.programmeId) errors.programmeId = 'Choose your programme.'
  body.programmeId = values.programmeId

  const maxSemesters = programme ? Math.min(programme.durationSemesters, MAX_SEMESTERS) : MAX_SEMESTERS
  for (const [field, rule] of Object.entries(numberRules(maxSemesters))) {
    const result = parseNumber(values[field], rule)
    if (result.error) errors[field] = result.error
    else body[field] = result.value
  }

  body.skills = values.skills

  body.projects = []
  values.projects.forEach((row, index) => {
    const title = row.title.trim()
    const description = row.description.trim()
    const link = row.link.trim()
    if (!title && !description && !link) return
    if (!title) errors[`projects.${index}.title`] = 'Enter a title.'
    else if (title.length > MAX_PROJECT_TITLE) errors[`projects.${index}.title`] = `At most ${MAX_PROJECT_TITLE} characters.`
    if (description.length > MAX_PROJECT_DESCRIPTION) {
      errors[`projects.${index}.description`] = `At most ${MAX_PROJECT_DESCRIPTION} characters.`
    }
    if (link && linkError(link)) errors[`projects.${index}.link`] = linkError(link)
    const project = { title }
    if (description) project.description = description
    if (link) project.link = link
    body.projects.push(project)
  })

  body.links = []
  values.links.forEach((row, index) => {
    const url = row.url.trim()
    if (!url) return
    if (linkError(url)) errors[`links.${index}`] = linkError(url)
    body.links.push(url)
  })

  return { errors, body }
}

function normalizeProjects(projects = []) {
  return projects.map(({ title, description, link }) => {
    const project = { title }
    if (description) project.description = description
    if (link) project.link = link
    return project
  })
}

function savedValue(field, profile) {
  if (field === 'programmeId') return currentProgrammeId(profile)
  if (field === 'projects') return normalizeProjects(profile.projects)
  if (field === 'skills' || field === 'links') return profile[field] ?? []
  return profile[field]
}

// D66: only the fields that differ from the loaded profile; lists are compared by value.
export function changedFields(body, profile) {
  return Object.fromEntries(
    Object.entries(body).filter(
      ([field, value]) => JSON.stringify(value) !== JSON.stringify(savedValue(field, profile) ?? null)
    )
  )
}

export const resetsVerification = (changes) => VERIFICATION_FIELDS.some((field) => field in changes)

// Top-level field errors go under the inputs; nested paths and conflicts go to the summary.
export function splitServerError(error) {
  const fields = Object.fromEntries(
    Object.entries(fieldErrors(error)).filter(([field]) => FORM_FIELDS.includes(field))
  )
  const details = error instanceof ApiError && Array.isArray(error.details) ? error.details : []
  const items = details
    .filter((item) => item && typeof item.message === 'string' && item.message)
    .map((item) => ({
      path: typeof item.path === 'string' ? item.path.replace(/^body\.?/, '') : '',
      message: item.message,
    }))
  const others = error?.status === 409 ? items : items.filter((item) => !FORM_FIELDS.includes(item.path))
  const showSummary = others.length > 0 || Object.keys(fields).length === 0
  return { fields, summary: showSummary ? { message: errorMessage(error), items: others } : null }
}
