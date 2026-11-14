import { formatDateTime } from './dates.js'

// Plain text for WhatsApp (D101): *bold* markers only, no HTML, no emojis, no personal data.

const hasValue = (value) => value !== null && value !== undefined && String(value).trim() !== ''

const LEVEL_LABELS = { university: 'University', department: 'Department' }

export function driveLevelLabel(level) {
  return LEVEL_LABELS[level] ?? (level ? String(level) : '-')
}

export function formatPackage(packageLpa) {
  return hasValue(packageLpa) ? `${packageLpa} LPA` : '-'
}

// '1 active backlog', '0 active backlogs', '2 active backlogs'
export function activeBacklogsText(count) {
  return `${count} active ${Number(count) === 1 ? 'backlog' : 'backlogs'}`
}

// Short criteria parts for the student's drive cards (D102).
export function criteriaParts(target) {
  const parts = []
  if (hasValue(target?.minCgpa)) parts.push(`CGPA at least ${target.minCgpa}`)
  if (hasValue(target?.minTenth)) parts.push(`10th at least ${target.minTenth}%`)
  if (hasValue(target?.minTwelfth)) parts.push(`12th at least ${target.minTwelfth}%`)
  parts.push(
    hasValue(target?.maxActiveBacklogs)
      ? `Up to ${activeBacklogsText(target.maxActiveBacklogs)}`
      : 'Default backlog limit applies'
  )
  return parts
}

function targetLine(target, programmeLabel) {
  const programme = programmeLabel?.(target.programmeId) || 'Programme'
  const head = hasValue(target.yearOfPassing) ? `${programme}, ${target.yearOfPassing}` : programme
  const parts = []
  if (hasValue(target.minCgpa)) parts.push(`CGPA at least ${target.minCgpa}`)
  if (hasValue(target.minTenth)) parts.push(`10th at least ${target.minTenth}%`)
  if (hasValue(target.minTwelfth)) parts.push(`12th at least ${target.minTwelfth}%`)
  parts.push(
    hasValue(target.maxActiveBacklogs)
      ? `up to ${activeBacklogsText(target.maxActiveBacklogs)}`
      : 'default backlog limit'
  )
  return `- ${head}: ${parts.join(', ')}`
}

// programmeLabel(programmeId) returns a display name; link is the drive page URL.
export function buildWhatsAppMessage(drive, { programmeLabel, link } = {}) {
  const lines = []
  const add = (label, value) => {
    if (hasValue(value)) lines.push(label ? `${label}: ${String(value).trim()}` : String(value).trim())
  }

  lines.push(`*Placement drive: ${drive?.company?.name?.trim() || 'Company'}*`)
  add('Role', drive?.roleTitle)
  add('Location', drive?.location)
  add('Package (LPA)', drive?.packageLpa)

  const targets = Array.isArray(drive?.targets) ? drive.targets : []
  if (targets.length > 0) {
    lines.push('Eligible:')
    for (const target of targets) lines.push(targetLine(target, programmeLabel))
  }

  if (hasValue(drive?.dates?.registrationClosesAt)) {
    lines.push(`Register by ${formatDateTime(drive.dates.registrationClosesAt)}`)
  }
  if (hasValue(drive?.dates?.driveDate)) {
    lines.push(`Drive date ${formatDateTime(drive.dates.driveDate)}`)
  }
  add('Dress code', drive?.instructions?.dressCode)
  add('Venue', drive?.instructions?.venue)
  add('', link)

  return lines.join('\n')
}
