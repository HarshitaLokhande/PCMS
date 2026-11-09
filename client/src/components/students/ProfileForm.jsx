import { useState } from 'react'
import { createProfile, updateProfile } from '../../api/students.js'
import { Alert, Badge, Button, Input, Modal, Select } from '../ui'
import {
  MAX_LINKS,
  MAX_PROJECTS,
  MAX_SKILLS,
  addSkills,
  buildProfileBody,
  changedFields,
  currentProgrammeId,
  emptyLinkRow,
  emptyProjectRow,
  initialValues,
  resetsVerification,
  splitServerError,
} from './profileFields.js'

const DECIMAL = { type: 'text', inputMode: 'decimal', autoComplete: 'off' }
const NUMERIC = { type: 'text', inputMode: 'numeric', autoComplete: 'off' }
const URL_FIELD = { type: 'url', inputMode: 'url', autoComplete: 'off', placeholder: 'https://' }

const legendClasses = 'mb-2 text-base font-semibold text-gray-900'
const responsiveButton = 'w-full md:w-auto'

function programmeOptions(programmes, departments, profile) {
  const departmentNames = new Map(departments.map((department) => [String(department._id), department.name]))
  const departmentLabel = (id) => departmentNames.get(String(id)) ?? 'Unknown department'
  const options = programmes.map((programme) => ({
    value: String(programme._id),
    label: `${programme.name} (${departmentLabel(programme.departmentId)})`,
  }))
  // The student's current programme may since have been made inactive; keep it selectable.
  const currentId = currentProgrammeId(profile)
  if (currentId && !options.some((option) => option.value === currentId)) {
    options.push({
      value: currentId,
      label: `${profile.programme.name} (${departmentLabel(profile.departmentId)}) - no longer offered`,
    })
  }
  return options
}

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

export default function ProfileForm({ mode, profile, programmes, departments, onSaved, onCancel }) {
  const isEdit = mode === 'edit'
  const [values, setValues] = useState(() => initialValues(isEdit ? profile : null))
  const [skillDraft, setSkillDraft] = useState('')
  const [errors, setErrors] = useState({})
  const [summary, setSummary] = useState(null)
  const [info, setInfo] = useState('')
  const [saving, setSaving] = useState(false)
  const [pendingChanges, setPendingChanges] = useState(null)

  const options = programmeOptions(programmes, departments, isEdit ? profile : null)
  const selectedProgramme = programmes.find((programme) => String(programme._id) === values.programmeId) ?? null

  function clearErrors(matches) {
    setErrors((previous) => {
      const keys = Object.keys(previous).filter(matches)
      if (keys.length === 0) return previous
      const next = { ...previous }
      for (const key of keys) delete next[key]
      return next
    })
  }

  function setField(field, value) {
    setValues((previous) => ({ ...previous, [field]: value }))
    clearErrors((key) => key === field)
    setInfo('')
  }

  const fieldProps = (field) => ({
    name: field,
    value: values[field],
    onChange: (event) => setField(field, event.target.value),
    error: errors[field],
  })

  function commitSkills(texts, rest) {
    const result = addSkills(values.skills, texts)
    setValues((previous) => ({ ...previous, skills: result.skills }))
    setSkillDraft(result.rejected[0] ?? rest)
    if (result.error) setErrors((previous) => ({ ...previous, skills: result.error }))
    else clearErrors((key) => key === 'skills')
    setInfo('')
  }

  function handleSkillChange(event) {
    const text = event.target.value
    if (!text.includes(',')) {
      setSkillDraft(text)
      return
    }
    const parts = text.split(',')
    const rest = parts.pop()
    commitSkills(parts, rest)
  }

  function handleSkillKeyDown(event) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (skillDraft.trim()) commitSkills([skillDraft], '')
  }

  function removeSkill(skill) {
    setValues((previous) => ({ ...previous, skills: previous.skills.filter((item) => item !== skill) }))
    clearErrors((key) => key === 'skills')
    setInfo('')
  }

  function setRows(field, update) {
    setValues((previous) => ({ ...previous, [field]: update(previous[field]) }))
    setInfo('')
  }

  function updateRow(field, index, key, value, errorKey) {
    setRows(field, (rows) => rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)))
    clearErrors((errorPath) => errorPath === errorKey)
  }

  function addRow(field, row, max) {
    setRows(field, (rows) => (rows.length >= max ? rows : [...rows, row]))
  }

  // Row errors are keyed by position, so removing a row clears that section's errors.
  function removeRow(field, index) {
    setRows(field, (rows) => rows.filter((_, i) => i !== index))
    clearErrors((key) => key.startsWith(`${field}.`))
  }

  async function save(body) {
    setSaving(true)
    setSummary(null)
    try {
      const saved = isEdit ? await updateProfile(profile.userId, body) : await createProfile(body)
      onSaved(saved)
    } catch (error) {
      const { fields, summary: serverSummary } = splitServerError(error)
      setErrors(fields)
      setSummary(serverSummary)
      setSaving(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setSummary(null)
    setInfo('')

    let current = values
    let skillError = ''
    if (skillDraft.trim()) {
      const result = addSkills(values.skills, [skillDraft])
      if (result.rejected.length > 0) {
        skillError = result.error
      } else {
        current = { ...values, skills: result.skills }
        setValues(current)
        setSkillDraft('')
      }
    }

    const { errors: found, body } = buildProfileBody(current, { mode, programme: selectedProgramme })
    if (skillError) found.skills = skillError
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setSummary({ message: 'Please fix the highlighted fields.', items: [] })
      return
    }

    if (!isEdit) {
      save(body)
      return
    }
    const changes = changedFields(body, profile)
    if (Object.keys(changes).length === 0) {
      setInfo('Nothing changed.')
      return
    }
    if (profile.verified && resetsVerification(changes)) {
      setPendingChanges(changes)
      return
    }
    save(changes)
  }

  function confirmSave() {
    const changes = pendingChanges
    setPendingChanges(null)
    save(changes)
  }

  const semestersHint = selectedProgramme
    ? `A whole number from 0 to ${selectedProgramme.durationSemesters} for this programme.`
    : 'A whole number. Choose your programme first.'

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
      {options.length === 0 && (
        <Alert tone="warning">No programmes are open yet. Please contact the placement office.</Alert>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {isEdit && <Input label="Name" required autoComplete="name" {...fieldProps('name')} />}
        {isEdit && (
          <Input
            label="Email"
            value={profile.email ?? ''}
            readOnly
            disabled
            hint="Your email cannot be changed here."
          />
        )}
        <Input
          label="Enrollment number"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          hint="Letters, digits and / _ - . only. Stored in capitals."
          {...fieldProps('enrollmentNo')}
        />
        <Select
          label="Programme"
          required
          placeholder="Choose your programme"
          options={options}
          {...fieldProps('programmeId')}
        />
        <Input label="Batch" required hint="A year from 2000 to 2100." {...NUMERIC} {...fieldProps('batch')} />
        <Input
          label="Completed semesters"
          required
          hint={semestersHint}
          {...NUMERIC}
          {...fieldProps('completedSemesters')}
        />
        <Input label="CGPA" required hint="0 to 10, up to 2 decimals." {...DECIMAL} {...fieldProps('cgpa')} />
        <Input
          label="10th percentage"
          required
          hint="0 to 100, up to 2 decimals."
          {...DECIMAL}
          {...fieldProps('tenthPercent')}
        />
        <Input
          label="12th percentage"
          required
          hint="0 to 100, up to 2 decimals."
          {...DECIMAL}
          {...fieldProps('twelfthPercent')}
        />
        <Input
          label="Active backlogs"
          required
          hint="A whole number from 0 to 50."
          {...NUMERIC}
          {...fieldProps('activeBacklogs')}
        />
        <Input
          label="Cleared backlogs"
          required
          hint="A whole number from 0 to 50."
          {...NUMERIC}
          {...fieldProps('clearedBacklogs')}
        />
      </div>

      <fieldset className="min-w-0">
        <legend className={legendClasses}>Skills</legend>
        <div className="flex flex-col gap-2 md:flex-row md:items-start">
          <Input
            className="md:flex-1"
            label="Add a skill"
            autoComplete="off"
            enterKeyHint="enter"
            hint={`Type a skill and press Enter or a comma. ${values.skills.length} of ${MAX_SKILLS} added.`}
            value={skillDraft}
            onChange={handleSkillChange}
            onKeyDown={handleSkillKeyDown}
            error={errors.skills}
          />
          <Button
            variant="secondary"
            className={`${responsiveButton} md:mt-6`}
            onClick={() => commitSkills([skillDraft], '')}
            disabled={!skillDraft.trim()}
          >
            Add skill
          </Button>
        </div>
        {values.skills.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {values.skills.map((skill) => (
              <li key={skill} className="flex max-w-full min-w-0 items-center gap-1">
                <Badge tone="blue" wrap>
                  {skill}
                </Badge>
                <Button variant="ghost" size="sm" aria-label={`Remove skill ${skill}`} onClick={() => removeSkill(skill)}>
                  <span aria-hidden="true">&times;</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={legendClasses}>Projects</legend>
        <p className="mb-3 text-sm text-gray-600">
          Up to {MAX_PROJECTS}. A link is optional and must start with http:// or https://.
        </p>
        {values.projects.length > 0 && (
          <ol className="mb-3 flex flex-col gap-4">
            {values.projects.map((row, index) => (
              <li key={row.key} className="min-w-0 rounded-md border border-gray-200 p-3 md:p-4">
                <fieldset className="min-w-0">
                  <legend className="mb-2 text-sm font-semibold text-gray-800">Project {index + 1}</legend>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Input
                      label="Title"
                      required
                      autoComplete="off"
                      value={row.title}
                      onChange={(event) =>
                        updateRow('projects', index, 'title', event.target.value, `projects.${index}.title`)
                      }
                      error={errors[`projects.${index}.title`]}
                    />
                    <Input
                      label="Link"
                      {...URL_FIELD}
                      value={row.link}
                      onChange={(event) =>
                        updateRow('projects', index, 'link', event.target.value, `projects.${index}.link`)
                      }
                      error={errors[`projects.${index}.link`]}
                    />
                    <Input
                      className="md:col-span-2"
                      label="Description"
                      autoComplete="off"
                      hint="Up to 500 characters."
                      value={row.description}
                      onChange={(event) =>
                        updateRow('projects', index, 'description', event.target.value, `projects.${index}.description`)
                      }
                      error={errors[`projects.${index}.description`]}
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className={`mt-3 ${responsiveButton}`}
                    aria-label={`Remove project ${index + 1}`}
                    onClick={() => removeRow('projects', index)}
                  >
                    Remove project
                  </Button>
                </fieldset>
              </li>
            ))}
          </ol>
        )}
        <Button
          variant="secondary"
          className={responsiveButton}
          onClick={() => addRow('projects', emptyProjectRow(), MAX_PROJECTS)}
          disabled={values.projects.length >= MAX_PROJECTS}
        >
          Add project
        </Button>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={legendClasses}>Links</legend>
        <p className="mb-3 text-sm text-gray-600">
          Up to {MAX_LINKS}, such as GitHub or LinkedIn. Each must start with http:// or https://.
        </p>
        {values.links.length > 0 && (
          <ol className="mb-3 flex flex-col gap-3">
            {values.links.map((row, index) => (
              <li key={row.key} className="flex min-w-0 flex-col gap-2 md:flex-row md:items-start">
                <Input
                  className="md:flex-1"
                  label={`Link ${index + 1}`}
                  {...URL_FIELD}
                  value={row.url}
                  onChange={(event) => updateRow('links', index, 'url', event.target.value, `links.${index}`)}
                  error={errors[`links.${index}`]}
                />
                <Button
                  variant="secondary"
                  className={`${responsiveButton} md:mt-6`}
                  aria-label={`Remove link ${index + 1}`}
                  onClick={() => removeRow('links', index)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ol>
        )}
        <Button
          variant="secondary"
          className={responsiveButton}
          onClick={() => addRow('links', emptyLinkRow(), MAX_LINKS)}
          disabled={values.links.length >= MAX_LINKS}
        >
          Add link
        </Button>
      </fieldset>

      <div className="flex flex-col gap-3">
        {info && <Alert tone="info">{info}</Alert>}
        {summary && <ErrorSummary summary={summary} />}
        <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
          {isEdit && (
            <Button variant="secondary" className={responsiveButton} onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button type="submit" className={responsiveButton} loading={saving}>
            {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Create profile'}
          </Button>
        </div>
      </div>

      <Modal
        open={pendingChanges !== null}
        onClose={() => setPendingChanges(null)}
        title="Verification will be reset"
        footer={
          <>
            <Button variant="secondary" className="w-full sm:w-auto" onClick={() => setPendingChanges(null)}>
              Cancel
            </Button>
            <Button className="w-full sm:w-auto" onClick={confirmSave}>
              Save anyway
            </Button>
          </>
        }
      >
        <p>
          Saving these changes will mark your profile as not verified. A coordinator must verify it again before you
          can apply.
        </p>
      </Modal>
    </form>
  )
}
