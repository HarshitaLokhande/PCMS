import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { Alert, Button, Input, Modal, Select } from '../ui'

const NAME_MIN = 2
const NAME_MAX = 100
const MAX_SEMESTERS = 20
const RELOAD_STATUSES = [403, 409]

const sameId = (a, b) => a != null && b != null && String(a) === String(b)

function parseWholeNumber(text, { min, max, label }) {
  const trimmed = typeof text === 'string' ? text.trim() : ''
  if (!trimmed) return { error: `Enter ${label}.` }
  if (!/^\d+$/.test(trimmed)) return { error: `Enter a whole number for ${label}.` }
  const value = Number(trimmed)
  if (value < min || value > max) {
    return { error: `${label} must be from ${min} to ${max}.` }
  }
  return { value }
}

function validateName(name) {
  const clean = name.trim()
  if (clean.length < NAME_MIN || clean.length > NAME_MAX) {
    return `Use ${NAME_MIN} to ${NAME_MAX} characters.`
  }
  return ''
}

// Add or edit a programme. Department and category cannot move on edit (server rejects them).
export default function ProgrammeFormDialog({
  programme,
  departments,
  categories,
  user,
  onCreate,
  onUpdate,
  onClose,
  onDone,
  onReload,
}) {
  const formId = useId()
  const isEdit = Boolean(programme)
  const isAdmin = user?.role === 'admin'
  const isPo = user?.role === 'po'
  const poDepartmentId = user?.departmentId ? String(user.departmentId) : ''
  const poCategoryId = user?.categoryId ? String(user.categoryId) : ''

  const fixedDepartmentId = isPo ? poDepartmentId : ''
  const fixedDepartmentName =
    departments.find((row) => sameId(row._id, fixedDepartmentId))?.name ||
    (fixedDepartmentId ? 'Your department' : 'No department on your account')

  const [name, setName] = useState(programme?.name ?? '')
  const [departmentId, setDepartmentId] = useState(
    isEdit ? String(programme.departmentId) : isAdmin ? '' : fixedDepartmentId
  )
  const [categoryId, setCategoryId] = useState(
    isEdit ? String(programme.categoryId) : poCategoryId || ''
  )
  const [durationText, setDurationText] = useState(
    programme?.durationSemesters != null ? String(programme.durationSemesters) : ''
  )
  const [placementText, setPlacementText] = useState(
    programme?.placementStartsAfterSemester != null
      ? String(programme.placementStartsAfterSemester)
      : ''
  )
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({
    message: '',
    name: '',
    departmentId: '',
    categoryId: '',
    durationSemesters: '',
    placementStartsAfterSemester: '',
  })
  const failureRef = useRef(null)

  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  const departmentOptions = useMemo(
    () =>
      departments
        .filter((row) => row.active !== false || (isEdit && sameId(row._id, programme?.departmentId)))
        .map((row) => ({ value: String(row._id), label: row.name })),
    [departments, isEdit, programme?.departmentId]
  )

  const categoryOptions = useMemo(() => {
    let list = categories.filter(
      (row) => row.active !== false || (isEdit && sameId(row._id, programme?.categoryId))
    )
    if (isPo && poCategoryId) {
      list = list.filter((row) => sameId(row._id, poCategoryId))
    }
    return list.map((row) => ({ value: String(row._id), label: row.name }))
  }, [categories, isEdit, isPo, poCategoryId, programme?.categoryId])

  const localNameError = validateName(name)
  const durationParsed = parseWholeNumber(durationText, {
    min: 1,
    max: MAX_SEMESTERS,
    label: 'duration in semesters',
  })
  const placementParsed = parseWholeNumber(placementText, {
    min: 0,
    max: MAX_SEMESTERS,
    label: 'placement start semester',
  })

  let placementRangeError = ''
  if (!durationParsed.error && !placementParsed.error && placementParsed.value > durationParsed.value) {
    placementRangeError = 'Placement start cannot be larger than the duration.'
  }

  const createDepartmentId = isAdmin ? departmentId : fixedDepartmentId
  const localDepartmentError =
    !isEdit && !createDepartmentId ? 'Choose a department.' : !isEdit && isPo && !fixedDepartmentId
      ? 'Your account has no department, so you cannot add a programme.'
      : ''
  const localCategoryError = !isEdit && !categoryId ? 'Choose a category.' : ''

  function close() {
    if (!saving) onClose()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setChecked(true)

    const blocked =
      localNameError ||
      durationParsed.error ||
      placementParsed.error ||
      placementRangeError ||
      (!isEdit && (localDepartmentError || localCategoryError))
    if (blocked) return

    setSaving(true)
    setFailure({
      message: '',
      name: '',
      departmentId: '',
      categoryId: '',
      durationSemesters: '',
      placementStartsAfterSemester: '',
    })

    try {
      if (isEdit) {
        const changes = {}
        const cleanName = name.trim()
        if (cleanName !== programme.name) changes.name = cleanName
        if (durationParsed.value !== programme.durationSemesters) {
          changes.durationSemesters = durationParsed.value
        }
        if (placementParsed.value !== programme.placementStartsAfterSemester) {
          changes.placementStartsAfterSemester = placementParsed.value
        }
        if (Object.keys(changes).length === 0) {
          setSaving(false)
          onClose()
          return
        }
        await onUpdate(programme._id, changes)
        setSaving(false)
        onDone(`${cleanName} was saved.`)
      } else {
        const body = {
          name: name.trim(),
          departmentId: createDepartmentId,
          categoryId,
          durationSemesters: durationParsed.value,
          placementStartsAfterSemester: placementParsed.value,
        }
        await onCreate(body)
        setSaving(false)
        onDone(`${body.name} was added.`)
      }
    } catch (error) {
      const fields = fieldErrors(error)
      setFailure({
        message: errorMessage(error),
        name: fields.name ?? '',
        departmentId: fields.departmentId ?? '',
        categoryId: fields.categoryId ?? '',
        durationSemesters: fields.durationSemesters ?? '',
        placementStartsAfterSemester: fields.placementStartsAfterSemester ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onReload?.()
      }
    }
  }

  const title = isEdit ? 'Edit programme' : 'Add programme'
  const failedTitle = isEdit ? 'The programme was not saved' : 'The programme was not added'

  return (
    <Modal
      open
      onClose={close}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving} className="w-full sm:w-auto">
            {saving ? 'Saving...' : isEdit ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {failure.message && (
          <div ref={failureRef}>
            <Alert tone="error" title={failedTitle}>
              <p>{failure.message}</p>
            </Alert>
          </div>
        )}

        <Input
          label="Name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={NAME_MAX}
          autoComplete="off"
          error={(checked && localNameError) || failure.name || undefined}
          disabled={saving}
        />

        {isEdit ? (
          <Input
            label="Department"
            value={
              departments.find((row) => sameId(row._id, programme.departmentId))?.name || '-'
            }
            readOnly
            disabled
          />
        ) : isAdmin ? (
          <Select
            label="Department"
            required
            options={departmentOptions}
            value={departmentId}
            onChange={(event) => setDepartmentId(event.target.value)}
            placeholder="Choose a department"
            error={(checked && localDepartmentError) || failure.departmentId || undefined}
            disabled={saving}
          />
        ) : (
          <Input label="Department" value={fixedDepartmentName} readOnly disabled />
        )}

        {isEdit ? (
          <Input
            label="Category"
            value={categories.find((row) => sameId(row._id, programme.categoryId))?.name || '-'}
            readOnly
            disabled
          />
        ) : (
          <Select
            label="Category"
            required
            options={categoryOptions}
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            placeholder="Choose a category"
            error={(checked && localCategoryError) || failure.categoryId || undefined}
            disabled={saving || (isPo && Boolean(poCategoryId) && categoryOptions.length <= 1)}
          />
        )}

        <Input
          label="Duration (semesters)"
          required
          inputMode="numeric"
          value={durationText}
          onChange={(event) => setDurationText(event.target.value)}
          autoComplete="off"
          hint={`Whole number from 1 to ${MAX_SEMESTERS}.`}
          error={(checked && durationParsed.error) || failure.durationSemesters || undefined}
          disabled={saving}
        />

        <Input
          label="Placement starts after semester"
          required
          inputMode="numeric"
          value={placementText}
          onChange={(event) => setPlacementText(event.target.value)}
          autoComplete="off"
          hint={`Whole number from 0 to ${MAX_SEMESTERS}, not larger than the duration.`}
          error={
            (checked && (placementParsed.error || placementRangeError)) ||
            failure.placementStartsAfterSemester ||
            undefined
          }
          disabled={saving}
        />
      </form>
    </Modal>
  )
}
