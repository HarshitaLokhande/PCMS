import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { updateAssignment } from '../../api/assignments.js'
import {
  ASSIGNMENT_FUNCTIONS,
  allowedFunctions,
  functionLabel,
} from '../../utils/assignmentRights.js'
import { Alert, Button, Checkbox, Modal } from '../ui'
import {
  isUsableScopeForm,
  scopeFormFromAssignment,
  scopeFormsEqual,
  scopePayloadFromForm,
} from '../../utils/assignmentScopeForm.js'
import ScopePicker from './ScopePicker.jsx'

const SCOPE_REQUIRED_LINE =
  'A coordinator assignment needs a department, category or at least one programme.'

function roleWords(role) {
  if (!role) return ''
  return role.charAt(0).toUpperCase() + role.slice(1)
}

function sortedEqual(a, b) {
  const left = [...(a || [])].map(String).sort()
  const right = [...(b || [])].map(String).sort()
  return left.length === right.length && left.every((value, index) => value === right[index])
}

// D207: edit functions and scope; Save sends only changed fields.
export default function EditAssignmentDialog({
  assignment,
  user,
  myAssignmentForDrive,
  org,
  onClose,
  onDone,
  onReload,
}) {
  const initialFunctions = [...(assignment.functions || [])]
  const initialScope = scopeFormFromAssignment(assignment.scope)
  const [functions, setFunctions] = useState(initialFunctions)
  const [scopeForm, setScopeForm] = useState(initialScope)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const [checked, setChecked] = useState(false)

  const enabledFunctions = allowedFunctions(user, myAssignmentForDrive)
  const personRole = assignment.user?.role
  const needsScope = personRole === 'coordinator'
  const scopeMissing = needsScope && user.role !== 'coordinator' && !isUsableScopeForm(scopeForm)
  const functionsChanged = !sortedEqual(functions, initialFunctions)
  const scopeChanged = user.role !== 'coordinator' && !scopeFormsEqual(initialScope, scopeForm)
  const dirty = functionsChanged || scopeChanged
  const noFunction = functions.length === 0
  const canSave = dirty && !noFunction && !scopeMissing

  function close() {
    if (!saving) onClose()
  }

  function toggleFunction(fn, checkedValue) {
    setFunctions((current) =>
      checkedValue ? [...new Set([...current, fn])] : current.filter((value) => value !== fn)
    )
  }

  function updateScope(patch) {
    setScopeForm((current) => ({ ...current, ...patch }))
  }

  async function save() {
    if (saving) return
    setChecked(true)
    if (!canSave) return

    const body = {}
    if (functionsChanged) body.functions = functions
    if (scopeChanged) {
      const payload = scopePayloadFromForm(scopeForm, user.role)
      body.scope = payload ?? {}
    }

    setSaving(true)
    setFailure('')
    try {
      await updateAssignment(assignment.id, body)
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone('Assignment updated.')
  }

  return (
    <Modal
      open
      onClose={close}
      title="Edit assignment"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            onClick={save}
            loading={saving}
            disabled={!dirty || (checked && !canSave)}
            className="w-full sm:w-auto"
          >
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title="The assignment was not updated">
            <p>{failure}</p>
          </Alert>
        )}

        <div>
          <p className="text-sm text-gray-600">Person</p>
          <p className="mt-0.5 text-base font-medium text-gray-900">
            {assignment.user?.name || '-'}
          </p>
          <p className="text-sm text-gray-600">{roleWords(personRole)}</p>
        </div>

        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium text-gray-800">
            Functions
            <span className="ml-0.5 text-red-600" aria-hidden="true">
              *
            </span>
          </legend>
          {ASSIGNMENT_FUNCTIONS.map((fn) => {
            const enabled = enabledFunctions.includes(fn)
            return (
              <Checkbox
                key={fn}
                label={functionLabel(fn)}
                checked={functions.includes(fn)}
                onChange={(value) => toggleFunction(fn, value)}
                disabled={saving || !enabled}
              />
            )
          })}
          {checked && noFunction && (
            <p className="text-sm text-red-700">Choose at least one function.</p>
          )}
        </fieldset>

        <ScopePicker
          role={user.role}
          user={user}
          departmentId={scopeForm.departmentId}
          categoryId={scopeForm.categoryId}
          programmeIds={scopeForm.programmeIds}
          onChange={updateScope}
          departments={org?.departments ?? []}
          categories={org?.categories ?? []}
          programmes={org?.programmes ?? []}
          disabled={saving}
        />
        {checked && scopeMissing && <p className="text-sm text-red-700">{SCOPE_REQUIRED_LINE}</p>}
      </div>
    </Modal>
  )
}
