import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { roleLabel } from '../../utils/roles.js'
import { Alert, Button, Input, Modal, Select } from '../ui'
import {
  NAME_MAX,
  RELOAD_STATUSES,
  idValue,
  nameById,
  sameId,
  validateName,
} from './accountHelpers.js'

const ROLE_LOCKED =
  'The role cannot be changed. Create a new account if this person needs another role.'

// Edit name, department and category. Role and email stay read-only.
export default function EditAccountDialog({
  account,
  user,
  departments,
  categories,
  onUpdate,
  onClose,
  onDone,
  onReload,
}) {
  const formId = useId()
  const isAdmin = user?.role === 'admin'
  const isPoAccount = account.role === 'po'

  const [name, setName] = useState(account.name ?? '')
  const [departmentId, setDepartmentId] = useState(idValue(account.departmentId))
  const [categoryId, setCategoryId] = useState(idValue(account.categoryId))
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({
    message: '',
    name: '',
    departmentId: '',
    categoryId: '',
  })
  const failureRef = useRef(null)

  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  const departmentOptions = useMemo(() => {
    const rows = departments.filter(
      (row) => row.active !== false || sameId(row._id, account.departmentId)
    )
    const options = rows.map((row) => ({ value: String(row._id), label: row.name }))
    if (!isPoAccount) {
      options.unshift({ value: '', label: 'None' })
    }
    return options
  }, [departments, account.departmentId, isPoAccount])

  const categoryOptions = useMemo(() => {
    const rows = categories.filter(
      (row) => row.active !== false || sameId(row._id, account.categoryId)
    )
    const options = rows.map((row) => ({ value: String(row._id), label: row.name }))
    if (!isPoAccount) {
      options.unshift({ value: '', label: 'None' })
    }
    return options
  }, [categories, account.categoryId, isPoAccount])

  const localNameError = validateName(name)
  const originalDepartment = idValue(account.departmentId)
  const originalCategory = idValue(account.categoryId)
  const nameChanged = name.trim() !== (account.name ?? '').trim()
  const departmentChanged = isAdmin && departmentId !== originalDepartment
  const categoryChanged = isAdmin && categoryId !== originalCategory
  const hasChanges = nameChanged || departmentChanged || categoryChanged

  const readOnlyDepartmentName = nameById(departments, account.departmentId)
  const readOnlyCategoryName = account.categoryId
    ? nameById(categories, account.categoryId)
    : 'No category'

  function close() {
    if (!saving) onClose()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving || !hasChanges) return
    setChecked(true)
    if (localNameError) return

    const changes = {}
    if (nameChanged) changes.name = name.trim()
    if (departmentChanged) {
      changes.departmentId = departmentId || null
    }
    if (categoryChanged) {
      changes.categoryId = categoryId || null
    }
    if (Object.keys(changes).length === 0) return

    setSaving(true)
    setFailure({ message: '', name: '', departmentId: '', categoryId: '' })

    try {
      await onUpdate(account._id, changes)
      setSaving(false)
      onDone(`${name.trim()} was saved.`)
    } catch (error) {
      const fields = fieldErrors(error)
      setFailure({
        message: errorMessage(error),
        name: fields.name ?? '',
        departmentId: fields.departmentId ?? '',
        categoryId: fields.categoryId ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onReload?.()
      }
    }
  }

  return (
    <Modal
      open
      onClose={close}
      title="Edit account"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={saving}
            disabled={!hasChanges}
            className="w-full sm:w-auto"
          >
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {failure.message && (
          <div ref={failureRef}>
            <Alert tone="error" title="The account was not saved">
              <p>{failure.message}</p>
            </Alert>
          </div>
        )}

        <div className="min-w-0">
          <p className="mb-1 text-sm font-medium text-gray-700">Email</p>
          <p className="break-all text-base text-gray-900">{account.email}</p>
        </div>

        <div className="min-w-0">
          <p className="mb-1 text-sm font-medium text-gray-700">Role</p>
          <p className="text-base text-gray-900">{roleLabel(account.role)}</p>
          <p className="mt-1 text-sm text-gray-600">{ROLE_LOCKED}</p>
        </div>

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

        {isAdmin ? (
          <>
            <Select
              label="Department"
              required={isPoAccount}
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
              options={departmentOptions}
              error={failure.departmentId || undefined}
              disabled={saving}
            />
            <Select
              label="Category"
              required={isPoAccount}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              options={categoryOptions}
              error={failure.categoryId || undefined}
              disabled={saving}
            />
          </>
        ) : (
          <>
            <div className="min-w-0">
              <p className="mb-1 text-sm font-medium text-gray-700">Department</p>
              <p className="text-base text-gray-900">{readOnlyDepartmentName}</p>
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-sm font-medium text-gray-700">Category</p>
              <p className="text-base text-gray-900">{readOnlyCategoryName}</p>
            </div>
          </>
        )}
      </form>
    </Modal>
  )
}
