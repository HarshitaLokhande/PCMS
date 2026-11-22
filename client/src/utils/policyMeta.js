// Labels and help from synopsis 8.6 / 8.4. Groups and fixed keys follow D272.
// Number ranges live on the server only; this map never encodes limits.

export const POLICY_REASON_MIN = 1
export const POLICY_REASON_MAX = 500

export const POLICY_GROUP_ORDER = Object.freeze([
  'Offers and blocking',
  'Dream drives',
  'Offer choice',
  'Debarment',
  'Registration',
  'Defaults',
])

const OTHER_GROUP = 'Other'

// Key order matches D272 within each group.
export const POLICY_META = Object.freeze({
  onePerOffer: Object.freeze({
    group: 'Offers and blocking',
    label: 'One offer per student',
    help: 'When true, a student with an active full-time offer cannot apply to new normal drives.',
    type: 'boolean',
  }),
  rejectedOfferStillPlaced: Object.freeze({
    group: 'Offers and blocking',
    label: 'Declined offer still placed',
    help: 'When true, declining an offer still counts the student as placed and blocked.',
    type: 'boolean',
  }),
  companyCancelUnblocks: Object.freeze({
    group: 'Offers and blocking',
    label: 'Company cancel unblocks',
    help: 'When a company cancels an offer, the student is unblocked if no other offer remains.',
    type: 'boolean',
  }),
  internshipBlocksFullTime: Object.freeze({
    group: 'Offers and blocking',
    label: 'Internship blocks full-time',
    help: 'An internship blocks normal full-time drives while it runs; dream drives stay open separately.',
    type: 'boolean',
  }),
  blockTrigger: Object.freeze({
    group: 'Offers and blocking',
    label: 'Block trigger',
    help: 'When a student becomes blocked for new normal drives. Fixed to selection in version 1.',
    type: 'select',
    options: Object.freeze([{ value: 'selection', label: 'Selection' }]),
    fixed: true,
  }),
  dreamMode: Object.freeze({
    group: 'Dream drives',
    label: 'Dream mode',
    help: 'How a drive is marked as a dream company. Fixed to a CPC flag on the drive in version 1.',
    type: 'select',
    options: Object.freeze([{ value: 'cpcFlag', label: 'CPC flag' }]),
    fixed: true,
  }),
  maxDreamOffers: Object.freeze({
    group: 'Dream drives',
    label: 'Max dream offers',
    help: 'Cap on dream offers a student may hold. Unlimited means there is no cap.',
    type: 'nullableNumber',
  }),
  dreamAllowedDuringInternship: Object.freeze({
    group: 'Dream drives',
    label: 'Dream during internship',
    help: 'When true, dream drives stay open for a student who has a running internship.',
    type: 'boolean',
  }),
  offerChoiceDeadlineDays: Object.freeze({
    group: 'Offer choice',
    label: 'Offer choice deadline (days)',
    help: 'Days a student has to choose between offers; after that the offer with the earliest joining date becomes final.',
    type: 'number',
  }),
  multiOfferFallback: Object.freeze({
    group: 'Offer choice',
    label: 'Multi-offer fallback',
    help: 'What happens if the student does not choose in time. Fixed to earliest joining date in version 1.',
    type: 'select',
    options: Object.freeze([{ value: 'earliestJoiningDate', label: 'Earliest joining date' }]),
    fixed: true,
  }),
  debarDrivesDefault: Object.freeze({
    group: 'Debarment',
    label: 'Default debarment drives',
    help: 'Default number of drives a proposed debarment lasts when the PO does not set another length.',
    type: 'number',
  }),
  autoProposeDebarment: Object.freeze({
    group: 'Debarment',
    label: 'Auto-propose debarment',
    help: 'When true, a debarment is proposed automatically after withdrawal or no-show.',
    type: 'boolean',
  }),
  registrationWindowDays: Object.freeze({
    group: 'Registration',
    label: 'Registration window (days)',
    help: 'Default number of days registration stays open after a drive opens.',
    type: 'number',
  }),
  criteriaLockAfterPublish: Object.freeze({
    group: 'Registration',
    label: 'Lock criteria after publish',
    help: 'When true, eligibility criteria lock after the drive is published until unlocked with a reason.',
    type: 'boolean',
  }),
  registrationReopen: Object.freeze({
    group: 'Registration',
    label: 'Registration reopen',
    help: 'Whether a PO may reopen registration. Never means it stays closed; PO only allows the owner PO (or admin on university drives).',
    type: 'select',
    options: Object.freeze([
      { value: 'never', label: 'Never' },
      { value: 'poOnly', label: 'PO only' },
    ]),
  }),
  maxActiveBacklogsDefault: Object.freeze({
    group: 'Defaults',
    label: 'Default max active backlogs',
    help: 'Default active backlog limit used when a drive target does not set its own limit.',
    type: 'number',
  }),
})

const POLICY_KEY_ORDER = Object.freeze(Object.keys(POLICY_META))
const POLICY_KEY_INDEX = Object.freeze(
  Object.fromEntries(POLICY_KEY_ORDER.map((key, index) => [key, index]))
)

export function formatPolicyValue(meta, value) {
  if (!meta) {
    if (value === null) return 'null'
    if (value === undefined) return ''
    return String(value)
  }
  if (meta.type === 'boolean') return value ? 'Yes' : 'No'
  if (meta.type === 'nullableNumber') return value === null ? 'Unlimited' : String(value)
  if (meta.type === 'select') {
    const option = meta.options?.find((item) => item.value === value)
    return option?.label ?? String(value)
  }
  if (value === null || value === undefined) return ''
  return String(value)
}

function rowSort(a, b) {
  const ai = POLICY_KEY_INDEX[a.setting.key]
  const bi = POLICY_KEY_INDEX[b.setting.key]
  if (ai == null && bi == null) return a.setting.key.localeCompare(b.setting.key)
  if (ai == null) return 1
  if (bi == null) return -1
  return ai - bi
}

// Groups known keys in D272 order; unknown keys go last under "Other".
export function groupPolicySettings(settings) {
  const byGroup = new Map(POLICY_GROUP_ORDER.map((name) => [name, []]))
  const other = []

  for (const setting of settings) {
    const meta = POLICY_META[setting.key]
    if (!meta) {
      other.push({ setting, meta: null })
      continue
    }
    const list = byGroup.get(meta.group)
    if (list) list.push({ setting, meta })
    else other.push({ setting, meta })
  }

  const groups = POLICY_GROUP_ORDER.map((name) => ({
    name,
    rows: (byGroup.get(name) ?? []).slice().sort(rowSort),
  })).filter((group) => group.rows.length > 0)

  if (other.length > 0) {
    groups.push({ name: OTHER_GROUP, rows: other.slice().sort(rowSort) })
  }
  return groups
}
