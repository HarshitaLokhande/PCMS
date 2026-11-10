import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listDepartments, listProgrammes } from '../api/org.js'
import { listStudents } from '../api/students.js'
import StudentReviewDialog, { DeclarationBadge, VerifiedBadge } from '../components/students/StudentReviewDialog.jsx'
import { Alert, Button, ButtonLink, Input, Pagination, PageHeader, Select, Table } from '../components/ui'

const TITLE = 'Students'
const PAGE_SIZE = 20
const DEBOUNCE_MS = 400
const MAX_SEARCH_LENGTH = 100
const MIN_BATCH = 2000
const MAX_BATCH = 2100

const NO_STUDENTS_MESSAGE =
  'Nothing here yet. If you are a coordinator, students appear after you are assigned a group.'
const NO_MATCHES_MESSAGE = 'No students match these filters.'

const VERIFIED_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'true', label: 'Verified' },
  { value: 'false', label: 'Not verified' },
]

const DECLARATION_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'agree', label: 'Agree' },
  { value: 'do_not_agree', label: 'Do not agree' },
  { value: 'none', label: 'Not declared (none)' },
]

// Returns { value } for a usable batch filter, {} for an empty field and { error } otherwise.
function parseBatch(text) {
  if (!text) return {}
  const year = Number(text)
  if (!/^\d{4}$/.test(text) || year < MIN_BATCH || year > MAX_BATCH) {
    return { error: `Enter a year from ${MIN_BATCH} to ${MAX_BATCH}.` }
  }
  return { value: year }
}

function NameCell({ student }) {
  return (
    <div className="w-56 whitespace-normal">
      <p className="font-medium break-words text-gray-900">{student.name || '-'}</p>
      <p className="text-sm break-all text-gray-600">{student.email || '-'}</p>
    </div>
  )
}

export default function StudentsPage() {
  const [searchText, setSearchText] = useState('')
  const [batchText, setBatchText] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [appliedBatch, setAppliedBatch] = useState('')
  const [programmeId, setProgrammeId] = useState('')
  const [verified, setVerified] = useState('')
  const [declaration, setDeclaration] = useState('')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [programmeLoad, setProgrammeLoad] = useState({ options: [], error: '' })
  const [selected, setSelected] = useState(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(searchText.trim())
      setAppliedBatch(batchText.trim())
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [searchText, batchText])

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([listProgrammes({ active: true }, options), listDepartments(options)])
      .then(([programmes, departments]) => {
        const departmentName = (id) =>
          departments.items.find((department) => String(department._id) === String(id))?.name
        const sorted = [...programmes.items].sort((a, b) => a.name.localeCompare(b.name))
        setProgrammeLoad({
          options: sorted.map((programme) => {
            const department = departmentName(programme.departmentId)
            return {
              value: String(programme._id),
              label: department ? `${programme.name} (${department})` : programme.name,
            }
          }),
          error: '',
        })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setProgrammeLoad({ options: [], error: `Could not load programmes. ${errorMessage(error)}` })
      })
    return () => controller.abort()
  }, [])

  const batch = parseBatch(appliedBatch)
  const filters = useMemo(
    () => ({ q: appliedSearch, programmeId, batch: batch.value ?? '', verified, declaration }),
    [appliedSearch, programmeId, batch.value, verified, declaration]
  )
  const filterKey = JSON.stringify(filters)
  const hasFilters = Object.values(filters).some((value) => value !== '')

  // Any filter change starts again at page 1, also when the filters return to an earlier combination.
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listStudents({ ...filters, page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => setResult({ key: requestKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [filters, page, requestKey])

  const loading = result.key !== requestKey

  const updateRow = useCallback((profile) => {
    setResult((current) => ({
      ...current,
      items: current.items.map((item) => (item.userId === profile.userId ? { ...item, ...profile } : item)),
    }))
  }, [])

  const closeDialog = useCallback(() => setSelected(null), [])

  function changePage(next) {
    setPageState({ filterKey, page: next })
  }

  function clearFilters() {
    setSearchText('')
    setBatchText('')
    setAppliedSearch('')
    setAppliedBatch('')
    setProgrammeId('')
    setVerified('')
    setDeclaration('')
  }

  const canClear = Boolean(searchText || batchText || programmeId || verified || declaration)

  const columns = [
    { key: 'name', header: 'Name', render: (student) => <NameCell student={student} /> },
    { key: 'enrollmentNo', header: 'Enrollment no.' },
    { key: 'programme', header: 'Programme', render: (student) => student.programme?.name || '-' },
    { key: 'batch', header: 'Batch' },
    { key: 'cgpa', header: 'CGPA' },
    { key: 'activeBacklogs', header: 'Active backlogs' },
    {
      key: 'declaration',
      header: 'Declaration',
      render: (student) => <DeclarationBadge choice={student.declaration?.choice} />,
    },
    { key: 'verified', header: 'Verified', render: (student) => <VerifiedBadge verified={student.verified} /> },
    {
      key: 'review',
      header: <span className="sr-only">Actions</span>,
      render: (student) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSelected(student)}
          aria-label={`Review ${student.name || student.enrollmentNo}`}
        >
          Review
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle="Review student profiles and verify them."
        actions={
          <ButtonLink to="/students/import" variant="secondary" className="w-full md:w-auto">
            Import students
          </ButtonLink>
        }
      />

      <section aria-label="Filters" className="mb-4 rounded-lg border border-gray-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Search"
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            maxLength={MAX_SEARCH_LENGTH}
            placeholder="Name, email or enrollment number"
            autoComplete="off"
            className="md:col-span-2 lg:col-span-1"
          />
          <Select
            label="Programme"
            value={programmeId}
            onChange={(event) => setProgrammeId(event.target.value)}
            options={[{ value: '', label: 'All programmes' }, ...programmeLoad.options]}
            error={programmeLoad.error || undefined}
          />
          <Input
            label="Batch"
            inputMode="numeric"
            value={batchText}
            onChange={(event) => setBatchText(event.target.value)}
            maxLength={4}
            placeholder="For example 2026"
            autoComplete="off"
            error={batch.error}
          />
          <Select
            label="Verified"
            value={verified}
            onChange={(event) => setVerified(event.target.value)}
            options={VERIFIED_OPTIONS}
          />
          <Select
            label="Declaration"
            value={declaration}
            onChange={(event) => setDeclaration(event.target.value)}
            options={DECLARATION_OPTIONS}
          />
          <div className="flex items-end">
            <Button variant="secondary" onClick={clearFilters} disabled={!canClear} className="w-full lg:w-auto">
              Clear filters
            </Button>
          </div>
        </div>
      </section>

      {result.error && !loading ? (
        <Alert tone="error" title="Could not load students">
          <p>{result.error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full md:w-auto"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </Alert>
      ) : (
        <div className="flex flex-col gap-4">
          <Table
            label="Students"
            columns={columns}
            rows={result.items}
            rowKey="userId"
            loading={loading}
            emptyMessage={hasFilters ? NO_MATCHES_MESSAGE : NO_STUDENTS_MESSAGE}
          />
          {!loading && result.meta && (
            <Pagination
              label="Students pages"
              page={result.meta.page}
              limit={result.meta.limit}
              total={result.meta.total}
              onPageChange={changePage}
            />
          )}
        </div>
      )}

      {selected && (
        <StudentReviewDialog
          key={selected.userId}
          student={selected}
          onClose={closeDialog}
          onProfileChange={updateRow}
        />
      )}
    </>
  )
}
