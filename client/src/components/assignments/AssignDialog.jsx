import { useEffect, useRef, useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { createAssignment, listCandidates } from '../../api/assignments.js'
import {
  ASSIGNMENT_FUNCTIONS,
  allowedFunctions,
  functionLabel,
} from '../../utils/assignmentRights.js'
import { Alert, Button, Checkbox, Input, Modal, RadioGroup } from '../ui'
import {
  emptyScopeForm,
  isUsableScopeForm,
  scopePayloadFromForm,
} from '../../utils/assignmentScopeForm.js'
import ScopePicker from './ScopePicker.jsx'

const SEARCH_WAIT_MS = 300
const SCOPE_REQUIRED_LINE =
  'A coordinator assignment needs a department, category or at least one programme.'

function roleWords(role) {
  if (!role) return ''
  return role.charAt(0).toUpperCase() + role.slice(1)
}

// D205 / D207: search candidates, pick functions and optional scope, then create.
export default function AssignDialog({
  driveId,
  user,
  myAssignmentForDrive,
  org,
  onClose,
  onDone,
  onReload,
}) {
  const [query, setQuery] = useState('')
  const [candidates, setCandidates] = useState([])
  const [candidateState, setCandidateState] = useState({ loading: false, error: '', empty: false })
  const [selectedId, setSelectedId] = useState('')
  const [functions, setFunctions] = useState([])
  const [scopeForm, setScopeForm] = useState(emptyScopeForm)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const [checked, setChecked] = useState(false)
  const requestIdRef = useRef(0)

  const enabledFunctions = allowedFunctions(user, myAssignmentForDrive)
  const trimmedQuery = query.trim()
  const searchReady = trimmedQuery.length >= 2
  const shownCandidates = searchReady ? candidates : []
  const shownCandidateState = searchReady
    ? candidateState
    : { loading: false, error: '', empty: false }
  const selected = shownCandidates.find((row) => row.id === selectedId)
  const needsScope = selected?.role === 'coordinator'
  const scopeMissing = needsScope && !isUsableScopeForm(scopeForm)
  const noFunction = functions.length === 0
  const canSave = Boolean(selectedId) && !noFunction && !scopeMissing

  useEffect(() => {
    if (!searchReady) return undefined

    const controller = new AbortController()
    const requestId = ++requestIdRef.current
    const timer = setTimeout(() => {
      setCandidateState({ loading: true, error: '', empty: false })
      listCandidates({ driveId, q: trimmedQuery }, { signal: controller.signal })
        .then((items) => {
          if (requestId !== requestIdRef.current) return
          setCandidates(items)
          setCandidateState({ loading: false, error: '', empty: items.length === 0 })
        })
        .catch((error) => {
          if (controller.signal.aborted || error?.name === 'AbortError') return
          if (requestId !== requestIdRef.current) return
          setCandidates([])
          setCandidateState({ loading: false, error: errorMessage(error), empty: false })
        })
    }, SEARCH_WAIT_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [driveId, searchReady, trimmedQuery])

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

    setSaving(true)
    setFailure('')
    const scope =
      user.role === 'coordinator' ? undefined : scopePayloadFromForm(scopeForm, user.role)
    try {
      await createAssignment({
        userId: selectedId,
        driveId,
        functions,
        ...(scope ? { scope } : {}),
      })
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone('Assignment created.')
  }

  const radioOptions = shownCandidates.map((row) => ({
    value: row.id,
    label: row.name || 'Unnamed',
    description: `${roleWords(row.role)}${row.email ? ` · ${row.email}` : ''}`,
  }))

  return (
    <Modal
      open
      onClose={close}
      title="Assign person"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            onClick={save}
            loading={saving}
            disabled={checked && !canSave}
            className="w-full sm:w-auto"
          >
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title="The assignment was not created">
            <p>{failure}</p>
          </Alert>
        )}

        <Input
          label="Search by name"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSelectedId('')
          }}
          disabled={saving}
          hint="Type at least 2 characters."
        />

        {shownCandidateState.loading && <p className="text-sm text-gray-600">Searching...</p>}
        {shownCandidateState.error && (
          <Alert tone="error">
            <p>{shownCandidateState.error}</p>
          </Alert>
        )}
        {shownCandidateState.empty && (
          <p className="text-sm text-gray-600">No one can be assigned to this drive</p>
        )}
        {radioOptions.length > 0 && (
          <RadioGroup
            legend="Person"
            required
            options={radioOptions}
            value={selectedId}
            onChange={setSelectedId}
            disabled={saving}
            error={checked && !selectedId ? 'Choose a person.' : undefined}
          />
        )}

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
        {needsScope && user.role !== 'coordinator' && (
          <p className={scopeMissing && checked ? 'text-sm text-red-700' : 'text-sm text-gray-600'}>
            {SCOPE_REQUIRED_LINE}
          </p>
        )}
      </div>
    </Modal>
  )
}
