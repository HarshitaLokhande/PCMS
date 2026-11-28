import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { createDrive, updateDrive } from '../../api/drives.js'
import { Alert, Button, ButtonLink, Card, Checkbox, Input, Select, TagInput, Textarea } from '../ui'
import {
  INSTRUCTION_MAX,
  LOCKED_FIELDS,
  MAX_SKILL_LENGTH,
  MAX_SKILLS,
  MAX_TARGETS,
  TEXT_MAX,
  buildDrive,
  changedFields,
  createBody,
  emptyTargetRow,
  initialValues,
  sameId,
  serverErrors,
} from './driveFields.js'

const DECIMAL = { type: 'text', inputMode: 'decimal', autoComplete: 'off' }
const NUMERIC = { type: 'text', inputMode: 'numeric', autoComplete: 'off' }
const DATE_TIME = { type: 'datetime-local' }
const LEVEL_OPTIONS = [
  { value: 'university', label: 'University' },
  { value: 'department', label: 'Department' },
]
const responsiveButton = 'w-full md:w-auto'

const drivePath = (id) => `/drives/${encodeURIComponent(id)}`

function ErrorSummary({ summary }) {
  return (
    <Alert tone="error" title={summary.message}>
      {summary.items.length > 0 && (
        <ul className="list-disc pl-5">
          {summary.items.map((item, index) => (
            <li key={index}>
              {item.path ? `${item.path}: ` : ''}
              {item.message}
            </li>
          ))}
        </ul>
      )}
    </Alert>
  )
}

// Keeps a stored value selectable even when it is no longer in the list, so the select shows it.
function withCurrent(options, value, label) {
  if (!value || options.some((option) => option.value === value)) return options
  return [...options, { value, label }]
}

function TargetRow({ row, index, errors, disabled, programmeOptions, yearOptions, onChange, onRemove }) {
  const number = index + 1
  const path = `targets.${index}`
  const fieldError = (field) => errors[`${path}.${field}`]
  const field = (name) => ({ value: row[name], onChange: (event) => onChange(name, event.target.value), error: fieldError(name), disabled })

  return (
    <fieldset className="min-w-0 rounded-md border border-gray-200 p-3 md:p-4">
      <legend className="px-1 text-sm font-semibold text-gray-800">Target {number}</legend>
      {errors[path] && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {errors[path]}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Select
          label="Programme"
          required
          placeholder="Choose a programme"
          options={programmeOptions}
          className="md:col-span-2"
          {...field('programmeId')}
        />
        <Select
          label="Year of passing"
          required
          placeholder={yearOptions.length > 0 ? 'Choose a year' : 'Choose a session first'}
          options={withCurrent(yearOptions, row.yearOfPassing, `${row.yearOfPassing} (not in this session)`)}
          {...field('yearOfPassing')}
        />
        <Input label="Minimum CGPA" hint="0 to 10, up to 2 decimals." {...DECIMAL} {...field('minCgpa')} />
        <Input label="Minimum 10th %" hint="0 to 100, up to 2 decimals." {...DECIMAL} {...field('minTenth')} />
        <Input label="Minimum 12th %" hint="0 to 100, up to 2 decimals." {...DECIMAL} {...field('minTwelfth')} />
        <Input
          label="Maximum active backlogs"
          hint="A whole number from 0 to 50. Leave empty to use the default limit."
          {...NUMERIC}
          {...field('maxActiveBacklogs')}
        />
      </div>
      <Button
        variant="secondary"
        size="sm"
        className={`mt-3 ${responsiveButton}`}
        onClick={onRemove}
        disabled={disabled}
        aria-label={`Remove target ${number}`}
      >
        Remove
      </Button>
    </fieldset>
  )
}

/**
 * mode 'create' or 'edit'. Lists come from DriveFormPage: companies, sessions (all), programmes (active),
 * departments (all). policyDays is the registrationWindowDays setting. onSaved(drive, mode) runs after a save.
 */
export default function DriveForm({
  mode,
  drive,
  user,
  companies,
  companiesTruncated,
  sessions,
  programmes,
  departments,
  policyDays,
  defaultSession,
  onSaved,
}) {
  const isEdit = mode === 'edit'
  const isAdmin = user.role === 'admin'
  const [values, setValues] = useState(() => initialValues(isEdit ? drive : null, { user, sessionId: defaultSession }))
  const [errors, setErrors] = useState({})
  const [summary, setSummary] = useState(null)
  const [info, setInfo] = useState('')
  const [saving, setSaving] = useState(false)

  const readOnly = isEdit && drive.status === 'Completed'
  const locked = isEdit && !readOnly && Boolean(drive.criteriaLocked)
  // Sending a partial target list would drop the targets the caller cannot see (D87, D107).
  const hiddenTargets =
    isEdit &&
    (drive.hiddenTargetCount > 0 || (drive.targets ?? []).some((target, index) => target.targetIndex !== index))
  const isLocked = (field) => readOnly || (locked && LOCKED_FIELDS.includes(field)) || (field === 'targets' && hiddenTargets)
  const disabledFor = (field) => saving || isLocked(field)

  const departmentNames = useMemo(
    () => new Map(departments.map((department) => [String(department._id), department.name])),
    [departments]
  )
  const programmesById = useMemo(
    () => new Map(programmes.map((programme) => [String(programme._id), programme])),
    [programmes]
  )
  const departmentLabel = (id) => departmentNames.get(String(id)) ?? 'Unknown department'

  const level = isAdmin ? values.level : 'department'
  const ownerDepartmentId = isAdmin ? values.ownerDepartmentId : String(user.departmentId ?? '')
  const selectedSession = sessions.find((session) => sameId(session._id, values.sessionId)) ?? null
  const batches = useMemo(
    () => [...(selectedSession?.eligibleBatches ?? [])].sort((a, b) => a - b),
    [selectedSession]
  )

  const companyOptions = withCurrent(
    companies.map((company) => ({ value: String(company._id), label: company.name })),
    values.companyId,
    drive?.company?.name ?? 'Current company'
  )

  const sessionOptions = withCurrent(
    sessions
      .filter((session) => session.active)
      .map((session) => ({
        value: String(session._id),
        label: sameId(session._id, defaultSession) ? `${session.name} (default: latest active session)` : session.name,
      })),
    values.sessionId,
    selectedSession ? `${selectedSession.name} (inactive)` : 'Current session (inactive)'
  )

  const departmentOptions = withCurrent(
    departments
      .filter((department) => department.active !== false)
      .map((department) => ({ value: String(department._id), label: department.name })),
    values.ownerDepartmentId,
    `${departmentLabel(values.ownerDepartmentId)} (inactive)`
  )

  // Client-side narrowing only (D81); the server checks the same rules.
  const programmeOptions = programmes
    .filter((programme) => level !== 'department' || sameId(programme.departmentId, ownerDepartmentId))
    .filter((programme) => user.role !== 'po' || !user.categoryId || sameId(programme.categoryId, user.categoryId))
    .map((programme) => ({
      value: String(programme._id),
      label: `${programme.name} (${departmentLabel(programme.departmentId)})`,
    }))
  const programmeOptionsFor = (row) => {
    const programme = programmesById.get(row.programmeId)
    const label = programme
      ? `${programme.name} (${departmentLabel(programme.departmentId)}) - not allowed for this drive`
      : 'Current programme (no longer offered)'
    return withCurrent(programmeOptions, row.programmeId, label)
  }
  const yearOptions = batches.map((year) => ({ value: String(year), label: String(year) }))

  function clearErrors(matches) {
    setErrors((previous) => {
      const keys = Object.keys(previous).filter(matches)
      if (keys.length === 0) return previous
      const next = { ...previous }
      for (const key of keys) delete next[key]
      return next
    })
  }

  function setField(field, value, errorKey = field) {
    setValues((previous) => ({ ...previous, [field]: value }))
    clearErrors((key) => key === errorKey)
    setInfo('')
  }

  const textProps = (field, errorKey = field) => ({
    value: values[field],
    onChange: (event) => setField(field, event.target.value, errorKey),
    error: errors[errorKey],
    disabled: disabledFor(field),
  })

  function updateTarget(index, field, value) {
    setValues((previous) => ({
      ...previous,
      targets: previous.targets.map((row, position) => (position === index ? { ...row, [field]: value } : row)),
    }))
    clearErrors((key) => key === `targets.${index}.${field}` || key === `targets.${index}` || key === 'targets')
    setInfo('')
  }

  // Target errors are keyed by position, so removing a row clears them all.
  function removeTarget(index) {
    setValues((previous) => ({ ...previous, targets: previous.targets.filter((_, position) => position !== index) }))
    clearErrors((key) => key === 'targets' || key.startsWith('targets.'))
    setInfo('')
  }

  function addTarget() {
    setValues((previous) =>
      previous.targets.length >= MAX_TARGETS ? previous : { ...previous, targets: [...previous.targets, emptyTargetRow()] }
    )
    setInfo('')
  }

  async function save(body) {
    setSaving(true)
    try {
      const saved = isEdit ? await updateDrive(drive.id, body) : await createDrive(body)
      onSaved(saved, mode)
    } catch (error) {
      const { fields, summary: serverSummary } = serverErrors(error)
      setErrors(fields)
      setSummary(serverSummary)
      setSaving(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (saving || readOnly) return
    setSummary(null)
    setInfo('')

    const editable = (field) => !isLocked(field)
    const { errors: found, parsed } = buildDrive(values, {
      mode,
      user,
      drive: isEdit ? drive : null,
      editable,
      programmesById,
      batches,
      policyDays,
    })
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setSummary({ message: 'Please fix the highlighted fields.', items: [] })
      return
    }

    if (!isEdit) {
      save(createBody(parsed, { user }))
      return
    }
    const changes = changedFields(parsed, values, { drive, user, editable })
    if (Object.keys(changes).length === 0) {
      setInfo('Nothing changed.')
      return
    }
    save(changes)
  }

  const closesHint = isEdit
    ? 'IST. Must be after registration opens.'
    : typeof policyDays === 'number'
      ? `IST. Leave empty to use the default window of ${policyDays} ${policyDays === 1 ? 'day' : 'days'}.`
      : 'IST. Leave empty to use the default window.'

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      {readOnly && (
        <Alert tone="info" title="This drive is completed">
          A completed drive can only be read. Nothing here can be changed.
        </Alert>
      )}
      {locked && (
        <Alert tone="warning" title="Criteria are locked">
          <p>
            Criteria are locked. Unlock them from the{' '}
            <Link
              to={drivePath(drive.id)}
              className="font-medium text-accent-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              drive page
            </Link>{' '}
            to change them.
          </p>
          <p className="mt-1">Role title, location, package, skills, instructions and the drive date can still be changed.</p>
        </Alert>
      )}

      <Card title="Company and session">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Select
            label="Company"
            required
            placeholder={companyOptions.length > 0 ? 'Choose a company' : 'No companies yet'}
            options={companyOptions}
            {...textProps('companyId')}
          />
          <Select
            label="Session"
            required
            placeholder={sessionOptions.length > 0 ? 'Choose a session' : 'No active session'}
            options={sessionOptions}
            {...textProps('sessionId')}
          />
          {isAdmin ? (
            <Select label="Level" required options={LEVEL_OPTIONS} {...textProps('level')} />
          ) : (
            <Input label="Level" value="Department" readOnly disabled hint="A placement officer creates department-level drives." />
          )}
          {isAdmin && level === 'department' && (
            <Select
              label="Owner department"
              required
              placeholder="Choose the department"
              options={departmentOptions}
              {...textProps('ownerDepartmentId')}
            />
          )}
          {!isAdmin && (
            <Input
              label="Owner department"
              value={user.departmentId ? departmentLabel(user.departmentId) : 'No department on your account'}
              readOnly
              disabled
              error={errors.ownerDepartmentId}
            />
          )}
          {isAdmin && (
            <Checkbox
              label="Dream drive"
              description="Students with an offer can still apply to a dream drive."
              checked={values.isDream}
              onChange={(checked) => setField('isDream', checked)}
              error={errors.isDream}
              disabled={disabledFor('isDream')}
              className="md:col-span-2"
            />
          )}
        </div>
        {sessionOptions.length === 0 && (
          <Alert tone="warning" className="mt-4">
            There is no active placement session. An admin must add one before drives can be created.
          </Alert>
        )}
        {companies.length === 0 && (
          <Alert tone="warning" className="mt-4">
            No companies yet. Add one on the Companies page first.
          </Alert>
        )}
        {companiesTruncated && (
          <p className="mt-3 text-sm text-gray-600">Only the first {companies.length} companies by name are listed.</p>
        )}
      </Card>

      <Card title="Role">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input label="Role title" maxLength={TEXT_MAX} autoComplete="off" {...textProps('roleTitle')} />
          <Input label="Location" maxLength={TEXT_MAX} autoComplete="off" {...textProps('location')} />
          <Input
            label="Package (LPA)"
            hint="0 to 500, up to 2 decimals."
            {...DECIMAL}
            {...textProps('packageLpa')}
          />
          <TagInput
            label="Required skills"
            values={values.requiredSkills}
            onChange={(list) => setField('requiredSkills', list)}
            max={MAX_SKILLS}
            maxLength={MAX_SKILL_LENGTH}
            hint={`Press Enter or a comma after each skill. Up to ${MAX_SKILL_LENGTH} characters each.`}
            error={errors.requiredSkills}
            disabled={disabledFor('requiredSkills')}
            className="md:col-span-2"
          />
        </div>
      </Card>

      <Card title="Dates (IST)">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            label="Registration opens"
            required
            hint="IST."
            {...DATE_TIME}
            {...textProps('registrationOpensAt', 'dates.registrationOpensAt')}
          />
          <Input
            label="Registration closes"
            required={isEdit}
            hint={closesHint}
            {...DATE_TIME}
            {...textProps('registrationClosesAt', 'dates.registrationClosesAt')}
          />
          <Input
            label="Drive date"
            required
            hint="IST. Not before registration closes."
            {...DATE_TIME}
            {...textProps('driveDate', 'dates.driveDate')}
          />
        </div>
      </Card>

      <Card title="Instructions">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            label="Dress code"
            maxLength={INSTRUCTION_MAX.dressCode}
            autoComplete="off"
            {...textProps('dressCode', 'instructions.dressCode')}
          />
          <Input
            label="Venue"
            maxLength={INSTRUCTION_MAX.venue}
            autoComplete="off"
            {...textProps('venue', 'instructions.venue')}
          />
          <Textarea
            label="Notes"
            maxLength={INSTRUCTION_MAX.notes}
            hint={`${values.notes.length} of ${INSTRUCTION_MAX.notes} characters`}
            className="md:col-span-2"
            {...textProps('notes', 'instructions.notes')}
          />
        </div>
      </Card>

      <Card title="Targets">
        <p className="mb-3 text-sm text-gray-600">
          {values.targets.length} of {MAX_TARGETS} targets. A draft may have none; publishing needs at least one.
          {level === 'department' && ' Only programmes of the owner department are listed.'}
        </p>
        {hiddenTargets && !readOnly && (
          <Alert tone="info" className="mb-3">
            Some targets of this drive are outside your scope, so only an admin can change the target list.
          </Alert>
        )}
        {level === 'department' && !ownerDepartmentId && !isLocked('targets') && (
          <Alert tone="info" className="mb-3">
            Choose the owner department first to see its programmes.
          </Alert>
        )}
        {errors.targets && (
          <p role="alert" className="mb-3 text-sm text-red-700">
            {errors.targets}
          </p>
        )}
        {values.targets.length > 0 ? (
          <ol className="mb-3 flex flex-col gap-4">
            {values.targets.map((row, index) => (
              <li key={row.key} className="min-w-0">
                <TargetRow
                  row={row}
                  index={index}
                  errors={errors}
                  disabled={disabledFor('targets')}
                  programmeOptions={programmeOptionsFor(row)}
                  yearOptions={yearOptions}
                  onChange={(field, value) => updateTarget(index, field, value)}
                  onRemove={() => removeTarget(index)}
                />
              </li>
            ))}
          </ol>
        ) : (
          <p className="mb-3 text-base text-gray-600">Nothing here yet.</p>
        )}
        {!isLocked('targets') && (
          <Button
            variant="secondary"
            className={responsiveButton}
            onClick={addTarget}
            disabled={saving || values.targets.length >= MAX_TARGETS}
          >
            Add target
          </Button>
        )}
      </Card>

      <div className="flex flex-col gap-3">
        {info && <Alert tone="info">{info}</Alert>}
        {summary && <ErrorSummary summary={summary} />}
        <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
          <ButtonLink to={isEdit ? drivePath(drive.id) : '/drives'} variant="secondary" className={responsiveButton}>
            {readOnly ? 'Back to the drive' : 'Cancel'}
          </ButtonLink>
          {!readOnly && (
            <Button type="submit" className={responsiveButton} loading={saving}>
              {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Create drive'}
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}
