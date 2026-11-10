import { useEffect, useRef, useState } from 'react'
import { ApiError, errorMessage } from '../api/client.js'
import { importStudents } from '../api/students.js'
import { Alert, Badge, Button, ButtonLink, Card, FileInput, PageHeader, Table } from '../components/ui'
import { useSlowHint } from '../hooks/useSlowHint.js'
import { downloadCsv, toCsv } from '../utils/csv.js'
import { formatDateTime } from '../utils/dates.js'

const MAX_FILE_BYTES = 1024 * 1024
const SLOW_HINT_MS = 4000

const COLUMNS = [
  'name',
  'email',
  'enrollmentNo',
  'department',
  'programme',
  'batch',
  'completedSemesters',
  'cgpa',
  'tenthPercent',
  'twelfthPercent',
  'activeBacklogs',
  'clearedBacklogs',
]

const TEMPLATE_EXAMPLE =
  'Example Student,example.student@college.edu,IT21999,Information Technology,M.Tech IT (2-year),2027,2,8.0,80,80,0,0'

const RULES = [
  'Save the file as CSV with UTF-8 encoding.',
  'Use exactly one header row with the column names above.',
  'At most 100 student rows and at most 1 MB.',
  'Write department and programme names as they appear in the system. Letter case does not matter.',
]

const PASSWORD_WARNING =
  'Temporary passwords are shown only once. Download or note them now. Leaving this page clears them.'

// Friendly checks only; the server checks the file again.
function fileProblem(file) {
  if (!file) return 'Choose a CSV file first.'
  if (!file.name.toLowerCase().endsWith('.csv')) return 'Choose a file that ends with .csv.'
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_FILE_BYTES) return 'This file is larger than 1 MB. Split it into smaller files.'
  return ''
}

function downloadTemplate() {
  downloadCsv('students-template.csv', `${COLUMNS.join(',')}\r\n${TEMPLATE_EXAMPLE}\r\n`)
}

function WrapCell({ children, breakAll = false }) {
  return (
    <div className={`w-56 whitespace-normal md:w-72 ${breakAll ? 'break-all' : 'break-words'}`}>{children}</div>
  )
}

function PasswordCell({ row, visible }) {
  if (!row.accountCreated) return <span className="text-gray-600">Not needed</span>
  if (!visible) {
    return (
      <>
        <span aria-hidden="true" className="tracking-widest text-gray-700">
          ••••••••
        </span>
        <span className="sr-only">Hidden</span>
      </>
    )
  }
  return <span className="font-mono text-gray-900">{row.temporaryPassword}</span>
}

function ResultSection({ title, children }) {
  return (
    <Card title={title}>
      <div className="flex flex-col gap-4">{children}</div>
    </Card>
  )
}

const errorColumns = [
  { key: 'line', header: 'Line' },
  { key: 'field', header: 'Field', render: (row) => row.field || '-' },
  { key: 'message', header: 'Message', render: (row) => <WrapCell>{row.message}</WrapCell> },
]

const skippedColumns = [
  { key: 'line', header: 'Line' },
  { key: 'email', header: 'Email', render: (row) => <WrapCell breakAll>{row.email || '-'}</WrapCell> },
  { key: 'reason', header: 'Reason', render: (row) => <WrapCell>{row.reason}</WrapCell> },
]

export default function ImportStudentsPage() {
  const [file, setFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [importing, setImporting] = useState(false)
  const [report, setReport] = useState(null)
  const [serverError, setServerError] = useState(null)
  const [showPasswords, setShowPasswords] = useState(false)
  const requestIdRef = useRef(0)
  const slow = useSlowHint(importing, SLOW_HINT_MS)

  // A response that arrives after leaving the page is dropped, so its passwords never reach state.
  useEffect(
    () => () => {
      requestIdRef.current += 1
    },
    []
  )

  function clearResults() {
    setReport(null)
    setServerError(null)
    setShowPasswords(false)
  }

  function handleFileChange(next) {
    clearResults()
    setFile(next)
    setFileError(next ? fileProblem(next) : '')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (importing) return
    const problem = fileProblem(file)
    setFileError(problem)
    if (problem) return

    clearResults()
    setImporting(true)
    const requestId = ++requestIdRef.current
    try {
      const data = await importStudents(file)
      if (requestId !== requestIdRef.current) return
      setReport({ ...data, finishedAt: new Date() })
    } catch (error) {
      if (requestId !== requestIdRef.current) return
      const details = error instanceof ApiError && Array.isArray(error.details) ? error.details : []
      setServerError({ message: errorMessage(error), details })
    } finally {
      if (requestId === requestIdRef.current) setImporting(false)
    }
  }

  const created = report ? report.imported.filter((row) => row.accountCreated && row.temporaryPassword) : []
  const warnOnLeave = importing || created.length > 0

  useEffect(() => {
    if (!warnOnLeave) return undefined
    function handleBeforeUnload(event) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [warnOnLeave])

  function downloadCredentials() {
    const rows = created.map((row) => [row.email, row.temporaryPassword])
    downloadCsv('student-credentials.csv', toCsv([['email', 'temporaryPassword'], ...rows]))
  }

  const importedColumns = [
    { key: 'line', header: 'Line' },
    { key: 'email', header: 'Email', render: (row) => <WrapCell breakAll>{row.email}</WrapCell> },
    {
      key: 'account',
      header: 'Account',
      render: (row) =>
        row.accountCreated ? (
          <Badge tone="green">Account created</Badge>
        ) : (
          <Badge tone="blue">Existing account</Badge>
        ),
    },
    {
      key: 'temporaryPassword',
      header: 'Temporary password',
      render: (row) => <PasswordCell row={row} visible={showPasswords} />,
    },
  ]

  return (
    <>
      <PageHeader
        title="Import students"
        subtitle="Add students from a CSV file. Imported profiles start as not verified."
        actions={
          <ButtonLink to="/students" variant="secondary" className="w-full md:w-auto">
            Back to students
          </ButtonLink>
        }
      />

      <div className="flex flex-col gap-6">
        <Card title="How to prepare the file">
          <div className="flex flex-col gap-4 text-base text-gray-700">
            <div>
              <h3 className="mb-2 font-semibold text-gray-900">Required columns</h3>
              <ul className="flex flex-wrap gap-2" aria-label="Required columns">
                {COLUMNS.map((column) => (
                  <li key={column}>
                    <Badge wrap>{column}</Badge>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 font-semibold text-gray-900">Rules</h3>
              <ul className="list-disc space-y-1 pl-5">
                {RULES.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </div>
            <p>
              New students get a temporary password. It is shown only once, right after the import, so keep this page
              open until you have saved it.
            </p>
            <div>
              <Button variant="secondary" onClick={downloadTemplate} className="w-full md:w-auto">
                Download template
              </Button>
            </div>
          </div>
        </Card>

        <Card title="Upload file">
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <FileInput
              label="CSV file"
              accept=".csv"
              file={file}
              onChange={handleFileChange}
              error={fileError || undefined}
              hint="UTF-8 CSV, at most 100 rows and 1 MB."
              disabled={importing}
            />
            {slow && <Alert tone="info">Importing can take up to a minute. Please keep this page open.</Alert>}
            <div>
              <Button type="submit" loading={importing} className="w-full md:w-auto">
                {importing ? 'Importing...' : 'Import'}
              </Button>
            </div>
          </form>
        </Card>

        {serverError && (
          <Alert tone="error" title="Import failed">
            <p>{serverError.message}</p>
            {serverError.details.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {serverError.details.map((item, index) => (
                  <li key={`${item?.path ?? ''}-${index}`}>
                    {item?.path ? `${item.path}: ${item.message}` : item?.message}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        )}

        {report && (
          <>
            <ResultSection title="Import result">
              {report.summary.failed > 0 ? (
                <Alert tone="warning" title="Import finished with some failed rows">
                  <p>
                    {report.summary.failed} of {report.summary.totalRows} rows failed. Fix them in the file and import
                    it again; students already imported will be skipped. Finished {formatDateTime(report.finishedAt)}.
                  </p>
                </Alert>
              ) : (
                <Alert tone="success" title="Import finished">
                  <p>Every row was processed. Finished {formatDateTime(report.finishedAt)}.</p>
                </Alert>
              )}
              <ul className="flex flex-wrap gap-2" aria-label="Summary">
                <li>
                  <Badge wrap>Total rows: {report.summary.totalRows}</Badge>
                </li>
                <li>
                  <Badge tone="green" wrap>
                    Created: {report.summary.created}
                  </Badge>
                </li>
                <li>
                  <Badge tone="blue" wrap>
                    Profiles added: {report.summary.profilesAdded}
                  </Badge>
                </li>
                <li>
                  <Badge tone={report.summary.skipped > 0 ? 'amber' : 'grey'} wrap>
                    Skipped: {report.summary.skipped}
                  </Badge>
                </li>
                <li>
                  <Badge tone={report.summary.failed > 0 ? 'red' : 'grey'} wrap>
                    Failed: {report.summary.failed}
                  </Badge>
                </li>
              </ul>
            </ResultSection>

            {report.errors.length > 0 && (
              <ResultSection title="Errors">
                <Table label="Import errors" columns={errorColumns} rows={report.errors} />
              </ResultSection>
            )}

            {report.skipped.length > 0 && (
              <ResultSection title="Skipped rows">
                <Table label="Skipped rows" columns={skippedColumns} rows={report.skipped} rowKey="line" />
              </ResultSection>
            )}

            {report.imported.length > 0 && (
              <ResultSection title="Imported rows">
                {created.length > 0 && (
                  <>
                    <Alert tone="warning">{PASSWORD_WARNING}</Alert>
                    <div className="flex flex-col gap-2 md:flex-row">
                      <Button
                        variant="secondary"
                        onClick={() => setShowPasswords((shown) => !shown)}
                        aria-pressed={showPasswords}
                        className="w-full md:w-auto"
                      >
                        {showPasswords ? 'Hide passwords' : 'Show passwords'}
                      </Button>
                      <Button variant="secondary" onClick={downloadCredentials} className="w-full md:w-auto">
                        Download credentials CSV
                      </Button>
                    </div>
                  </>
                )}
                <Table label="Imported rows" columns={importedColumns} rows={report.imported} rowKey="line" />
              </ResultSection>
            )}
          </>
        )}
      </div>
    </>
  )
}
