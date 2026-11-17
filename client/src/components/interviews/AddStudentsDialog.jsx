import { useEffect, useMemo, useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { listDriveApplicants } from '../../api/applications.js'
import { addEntries, getDriveBoard } from '../../api/interviews.js'
import {
  applicationStatusLabel,
  applicationStatusTone,
} from '../../utils/statusTones.js'
import { Alert, Badge, Button, Checkbox, Input, Modal, Table } from '../ui'

const PAGE_LIMIT = 100
const MAX_ROWS = 200
const MAX_SELECTED = 100

async function fetchApplicantsForStatus(driveId, status, signal, remaining) {
  const collected = []
  let page = 1
  let total = 0

  while (collected.length < remaining) {
    const { items, meta } = await listDriveApplicants(
      driveId,
      { page, limit: PAGE_LIMIT, status },
      { signal }
    )
    total = meta?.total ?? 0
    const batch = items || []
    if (batch.length === 0) break
    const room = remaining - collected.length
    collected.push(...batch.slice(0, room))
    if (batch.length < PAGE_LIMIT) break
    if (collected.length >= remaining) break
    page += 1
  }

  return { items: collected, total }
}

function studentKey(row) {
  return String(row.studentId ?? '')
}

function WrapCell({ children }) {
  return <div className="w-48 whitespace-normal break-words md:w-64">{children}</div>
}

// D191 / D201 / D208: add Shortlisted and InRound students to a panel; 200 and 207 are both normal.
export default function AddStudentsDialog({
  driveId,
  panel,
  roundId,
  onClose,
  onReload,
}) {
  const [load, setLoad] = useState({
    key: null,
    students: [],
    truncated: false,
    board: null,
    boardError: '',
    error: '',
  })
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState([])
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const [report, setReport] = useState(null)

  const loadKey = `${driveId}|${panel?.id}|${roundId}|students`

  useEffect(() => {
    if (!driveId || !panel?.id || !roundId) return undefined
    const controller = new AbortController()

    async function loadStudents() {
      try {
        const [shortlisted, inRound, boardResult] = await Promise.all([
          fetchApplicantsForStatus(driveId, 'Shortlisted', controller.signal, MAX_ROWS),
          fetchApplicantsForStatus(driveId, 'InRound', controller.signal, MAX_ROWS),
          getDriveBoard(driveId, { signal: controller.signal })
            .then((board) => ({ board, error: '' }))
            .catch((error) => {
              if (controller.signal.aborted || error?.name === 'AbortError') throw error
              return {
                board: null,
                error: `Who is already in this round could not be loaded. ${errorMessage(error)}`,
              }
            }),
        ])

        if (controller.signal.aborted) return

        const byStudent = new Map()
        for (const row of [...shortlisted.items, ...inRound.items]) {
          const key = studentKey(row)
          if (!key || byStudent.has(key)) continue
          byStudent.set(key, row)
        }

        const merged = [...byStudent.values()].sort((a, b) => {
          const left = String(a.snapshot?.enrollmentNo || '')
          const right = String(b.snapshot?.enrollmentNo || '')
          if (left !== right) return left.localeCompare(right, undefined, { sensitivity: 'base' })
          return String(a.id).localeCompare(String(b.id))
        })

        const truncated =
          shortlisted.total + inRound.total > MAX_ROWS || merged.length > MAX_ROWS
        const students = merged.slice(0, MAX_ROWS)

        setLoad({
          key: loadKey,
          students,
          truncated,
          board: boardResult.board,
          boardError: boardResult.error,
          error: '',
        })
      } catch (error) {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLoad({
          key: loadKey,
          students: [],
          truncated: false,
          board: null,
          boardError: '',
          error: errorMessage(error),
        })
      }
    }

    loadStudents()
    return () => controller.abort()
  }, [driveId, panel?.id, roundId, loadKey])

  const alreadyInRound = useMemo(() => {
    const ids = new Set()
    const rounds = load.board?.rounds || []
    for (const roundItem of rounds) {
      if (String(roundItem.round?.id) !== String(roundId)) continue
      for (const panelItem of roundItem.panels || []) {
        for (const entry of panelItem.entries || []) {
          if (entry.studentId != null && entry.studentId !== '') {
            ids.add(String(entry.studentId).toLowerCase())
          }
        }
      }
    }
    return ids
  }, [load.board, roundId])

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return load.students
    return load.students.filter((row) => {
      const name = String(row.snapshot?.name || '').toLowerCase()
      const enrollment = String(row.snapshot?.enrollmentNo || '').toLowerCase()
      return name.includes(q) || enrollment.includes(q)
    })
  }, [load.students, search])

  const selectedSet = useMemo(() => new Set(selected.map(String)), [selected])
  const loading = load.key !== loadKey
  const sentOrder = report?.sentOrder || []

  function close() {
    if (saving) return
    onClose?.(report ? { reload: true } : { reload: false })
  }

  function toggleStudent(studentId, checkedValue) {
    const id = String(studentId)
    setSelected((current) => {
      if (checkedValue) {
        if (current.includes(id) || current.length >= MAX_SELECTED) return current
        return [...current, id]
      }
      return current.filter((value) => value !== id)
    })
  }

  function selectVisible() {
    setSelected((current) => {
      const next = [...current]
      const seen = new Set(next)
      for (const row of visibleStudents) {
        if (next.length >= MAX_SELECTED) break
        const id = studentKey(row)
        if (!id) continue
        if (alreadyInRound.has(id.toLowerCase())) continue
        if (seen.has(id)) continue
        seen.add(id)
        next.push(id)
      }
      return next
    })
  }

  async function save() {
    if (saving || selected.length === 0) return
    setSaving(true)
    setFailure('')
    try {
      const ids = [...selected]
      const data = await addEntries(panel.id, ids)
      const nameById = new Map(
        load.students.map((row) => [studentKey(row), row.snapshot?.name || 'Unknown'])
      )
      setReport({
        ...data,
        sentOrder: ids,
        nameById,
      })
    } catch (error) {
      setFailure(errorMessage(error))
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
    } finally {
      setSaving(false)
    }
  }

  const errorColumns = [
    {
      key: 'position',
      header: 'Position',
      render: (row) => row.index,
    },
    {
      key: 'student',
      header: 'Student',
      render: (row) => (
        <WrapCell>{report?.nameById?.get(String(sentOrder[row.index - 1])) || 'Unknown'}</WrapCell>
      ),
    },
    {
      key: 'message',
      header: 'Message',
      render: (row) => <WrapCell>{row.message}</WrapCell>,
    },
  ]

  return (
    <Modal
      open
      onClose={close}
      title={`Add students · ${panel?.name || 'Panel'}`}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            {report ? 'Close' : 'Cancel'}
          </Button>
          {!report && (
            <Button
              onClick={save}
              loading={saving}
              disabled={selected.length === 0 || loading || Boolean(load.error)}
              className="w-full sm:w-auto"
            >
              {saving ? 'Saving...' : 'Add selected'}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title="Could not add students">
            <p>{failure}</p>
          </Alert>
        )}

        {report ? (
          <>
            <Alert tone={report.failed > 0 ? 'warning' : 'success'}>
              <p>
                Total {report.total}, succeeded {report.succeeded}, failed {report.failed}.
              </p>
            </Alert>
            {(report.errors || []).length > 0 && (
              <div className="max-h-64 min-w-0 overflow-auto rounded-md border border-gray-200">
                <Table
                  label="Add students errors"
                  columns={errorColumns}
                  rows={report.errors}
                  rowKey={(row) => `${row.index}-${row.studentId}`}
                />
              </div>
            )}
          </>
        ) : (
          <>
            {load.error && (
              <Alert tone="error" title="Could not load students">
                <p>{load.error}</p>
              </Alert>
            )}
            {load.boardError && <Alert tone="warning">{load.boardError}</Alert>}
            {load.truncated && (
              <p className="text-sm text-gray-600">Only the first 200 are shown.</p>
            )}

            {!load.error && (
              <>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <Input
                    label="Search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Name or enrollment number"
                    disabled={saving || loading}
                    className="flex-1"
                  />
                  <Button
                    variant="secondary"
                    onClick={selectVisible}
                    disabled={saving || loading || visibleStudents.length === 0}
                    className="w-full sm:w-auto"
                  >
                    Select visible
                  </Button>
                </div>

                <p className="text-sm text-gray-600">
                  {selected.length} of {MAX_SELECTED} selected
                </p>

                {loading ? (
                  <p className="text-sm text-gray-600">Loading students...</p>
                ) : visibleStudents.length === 0 ? (
                  <p className="text-sm text-gray-600">Nothing here yet</p>
                ) : (
                  <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
                    {visibleStudents.map((row) => {
                      const id = studentKey(row)
                      const inRound = alreadyInRound.has(id.toLowerCase())
                      const checked = selectedSet.has(id)
                      const atLimit = !checked && selected.length >= MAX_SELECTED
                      return (
                        <li key={row.id} className="min-w-0">
                          <Checkbox
                            label={row.snapshot?.name || 'Unknown'}
                            description={
                              inRound
                                ? `${row.snapshot?.enrollmentNo || '-'} · Already in this round`
                                : row.snapshot?.enrollmentNo || '-'
                            }
                            checked={checked}
                            onChange={(value) => toggleStudent(id, value)}
                            disabled={saving || inRound || atLimit}
                          />
                          <div className="mt-1 pl-11">
                            <Badge tone={applicationStatusTone(row.status)}>
                              {applicationStatusLabel(row.status)}
                            </Badge>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
