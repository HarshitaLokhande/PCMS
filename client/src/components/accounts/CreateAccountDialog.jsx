import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { roleLabel } from '../../utils/roles.js'
import { Alert, Button, Checkbox, Input, Modal, Select } from '../ui'
import {
  EMAIL_MAX,
  NAME_MAX,
  PASSWORD_LEAVE_WARNING,
  PASSWORD_ONCE_LINE,
  RELOAD_STATUSES,
  nameById,
  roleOptionsFor,
  validateEmail,
  validateName,
} from './accountHelpers.js'

// Create a staff account, then show the one-time temporary password until the caller confirms.
export default function CreateAccountDialog({
  user,
  departments,
  categories,
  onCreate,
  onClose,
  onDone,
  onReload,
}) {
  const formId = useId()
  const isAdmin = user?.role === 'admin'
  const poDepartmentId = user?.departmentId ? String(user.departmentId) : ''
  const poCategoryId = user?.categoryId ? String(user.categoryId) : ''
  const roleOptions = useMemo(() => roleOptionsFor(user?.role), [user?.role])

  const [role, setRole] = useState(
    roleOptions.some((option) => option.value === 'coordinator')
      ? 'coordinator'
      : (roleOptions[0]?.value ?? 'coordinator')
  )
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({
    message: '',
    name: '',
    email: '',
    role: '',
    departmentId: '',
    categoryId: '',
  })
  const [created, setCreated] = useState(null)
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const failureRef = useRef(null)
  const copyTimerRef = useRef(null)

  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    },
    []
  )

  const showingPassword = Boolean(created?.temporaryPassword)

  useEffect(() => {
    if (!showingPassword) return undefined
    function handleBeforeUnload(event) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [showingPassword])

  const departmentOptions = useMemo(() => {
    const rows = departments
      .filter((row) => row.active !== false)
      .map((row) => ({ value: String(row._id), label: row.name }))
    if (role !== 'po') {
      return [{ value: '', label: 'None' }, ...rows]
    }
    return rows
  }, [departments, role])

  const categoryOptions = useMemo(() => {
    const rows = categories
      .filter((row) => row.active !== false)
      .map((row) => ({ value: String(row._id), label: row.name }))
    if (role !== 'po') {
      return [{ value: '', label: 'None' }, ...rows]
    }
    return rows
  }, [categories, role])

  const poDepartmentName = nameById(departments, poDepartmentId)
  const poCategoryName = poCategoryId ? nameById(categories, poCategoryId) : 'No category'

  const localNameError = validateName(name)
  const localEmailError = validateEmail(email)
  const localDepartmentError =
    isAdmin && role === 'po' && !departmentId ? 'A placement officer needs a department.' : ''
  const localCategoryError =
    isAdmin && role === 'po' && !categoryId ? 'A placement officer needs a category.' : ''

  function tryClose() {
    if (saving) return
    if (showingPassword && !passwordSaved) return
    onClose()
  }

  async function handleCopy() {
    const password = created?.temporaryPassword
    if (!password || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(password)
      setCopied(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving || showingPassword) return
    setChecked(true)
    if (localNameError || localEmailError || localDepartmentError || localCategoryError) return

    const body = {
      name: name.trim(),
      email: email.trim(),
      role,
    }
    if (isAdmin) {
      if (departmentId) body.departmentId = departmentId
      if (categoryId) body.categoryId = categoryId
    }

    setSaving(true)
    setFailure({
      message: '',
      name: '',
      email: '',
      role: '',
      departmentId: '',
      categoryId: '',
    })

    try {
      const result = await onCreate(body)
      setSaving(false)
      setCreated({
        name: result.user?.name ?? body.name,
        email: result.user?.email ?? body.email,
        role: result.user?.role ?? body.role,
        temporaryPassword: result.temporaryPassword,
      })
      setPasswordSaved(false)
    } catch (error) {
      const fields = fieldErrors(error)
      setFailure({
        message: errorMessage(error),
        name: fields.name ?? '',
        email: fields.email ?? '',
        role: fields.role ?? '',
        departmentId: fields.departmentId ?? '',
        categoryId: fields.categoryId ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onReload?.()
      }
    }
  }

  function handleCloseAfterCreate() {
    if (!passwordSaved) return
    onDone(`${created.name} was created.`)
  }

  if (showingPassword) {
    return (
      <Modal
        open
        onClose={tryClose}
        title="Account created"
        footer={
          <Button
            onClick={handleCloseAfterCreate}
            disabled={!passwordSaved}
            className="w-full sm:w-auto"
          >
            Close
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <Alert tone="warning">{PASSWORD_LEAVE_WARNING}</Alert>
          <div className="min-w-0">
            <p className="font-medium break-words text-gray-900">{created.name}</p>
            <p className="break-all text-sm text-gray-600">{created.email}</p>
            <p className="mt-1 text-sm text-gray-700">{roleLabel(created.role)}</p>
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-sm font-medium text-gray-700">Temporary password</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
              <p className="min-w-0 flex-1 select-all break-all rounded-md border border-gray-300 bg-gray-50 px-3 py-2 font-mono text-base text-gray-900">
                {created.temporaryPassword}
              </p>
              <Button
                type="button"
                variant="secondary"
                onClick={handleCopy}
                className="w-full shrink-0 sm:w-auto"
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <p className="mt-2 text-sm text-gray-600">{PASSWORD_ONCE_LINE}</p>
          </div>
          <Checkbox
            label="I have saved the password"
            checked={passwordSaved}
            onChange={setPasswordSaved}
          />
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      open
      onClose={tryClose}
      title="Create staff account"
      footer={
        <>
          <Button variant="secondary" onClick={tryClose} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving} className="w-full sm:w-auto">
            {saving ? 'Creating...' : 'Create'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {failure.message && (
          <div ref={failureRef}>
            <Alert tone="error" title="The account was not created">
              <p>{failure.message}</p>
            </Alert>
          </div>
        )}

        <Select
          label="Role"
          required
          value={role}
          onChange={(event) => {
            const next = event.target.value
            setRole(next)
            if (next === 'po') {
              if (!departmentId) setDepartmentId('')
              if (!categoryId) setCategoryId('')
            }
          }}
          options={roleOptions}
          error={failure.role || undefined}
          disabled={saving}
        />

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

        <Input
          label="Email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          maxLength={EMAIL_MAX}
          autoComplete="off"
          error={(checked && localEmailError) || failure.email || undefined}
          disabled={saving}
        />

        {isAdmin ? (
          <>
            <Select
              label="Department"
              required={role === 'po'}
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
              options={departmentOptions}
              placeholder={role === 'po' ? 'Choose a department' : undefined}
              error={(checked && localDepartmentError) || failure.departmentId || undefined}
              disabled={saving}
            />
            <Select
              label="Category"
              required={role === 'po'}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              options={categoryOptions}
              placeholder={role === 'po' ? 'Choose a category' : undefined}
              error={(checked && localCategoryError) || failure.categoryId || undefined}
              disabled={saving}
            />
          </>
        ) : (
          <>
            <div className="min-w-0">
              <p className="mb-1 text-sm font-medium text-gray-700">Department</p>
              <p className="text-base text-gray-900">{poDepartmentName}</p>
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-sm font-medium text-gray-700">Category</p>
              <p className="text-base text-gray-900">{poCategoryName}</p>
            </div>
          </>
        )}
      </form>
    </Modal>
  )
}
