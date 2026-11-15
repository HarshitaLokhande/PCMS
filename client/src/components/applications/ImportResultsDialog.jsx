import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { importResults } from '../../api/applications.js'
import { Alert, Button, FileInput, Modal, Table } from '../ui'
import { downloadCsv } from '../../utils/csv.js'

const MAX_FILE_BYTES = 1024 * 1024
const TEMPLATE_HEADER = 'enrollmentNo,status,note'
const TEMPLATE_EXAMPLE = 'IT21999,Shortlisted,Ready for interviews'

function fileProblem(file) {
  if (!file) return 'Choose a CSV file first.'
  if (!file.name.toLowerCase().endsWith('.csv')) return 'Choose a file that ends with .csv.'
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_FILE_BYTES) return 'This file is larger than 1 MB. Split it into smaller files.'
  return ''
}

function downloadTemplate() {
  downloadCsv('results-template.csv', `${TEMPLATE_HEADER}\r\n${TEMPLATE_EXAMPLE}\r\n`)
}

function WrapCell({ children }) {
  return <div className="w-56 whitespace-normal break-words md:w-72">{children}</div>
}

const errorColumns = [
  { key: 'line', header: 'Line' },
  {
    key: 'enrollmentNo',
    header: 'Enrollment number',
    render: (row) => row.enrollmentNo || '-',
  },
  { key: 'message', header: 'Message', render: (row) => <WrapCell>{row.message}</WrapCell> },
]

// D172, D176: CSV import of Shortlisted / InRound / Rejected on the drive page. A 207 is a normal result.
export default function ImportResultsDialog({ driveId, onClose, onDone, onReload }) {
  const [file, setFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [importing, setImporting] = useState(false)
  const [report, setReport] = useState(null)
  const [serverError, setServerError] = useState('')

  function close() {
    if (!importing) onClose()
  }

  function handleFileChange(next) {
    setReport(null)
    setServerError('')
    setFile(next)
    setFileError(next ? fileProblem(next) : '')
  }

  async function handleUpload() {
    if (importing) return
    const problem = fileProblem(file)
    setFileError(problem)
    if (problem) return

    setReport(null)
    setServerError('')
    setImporting(true)
    try {
      const data = await importResults(driveId, file)
      setReport(data)
      // Keep the dialog open with the result panel (D176); the parent reloads applicants and the drive.
      await onDone?.(
        data.failed > 0
          ? `Import finished with ${data.succeeded} succeeded and ${data.failed} failed.`
          : `Import finished. ${data.succeeded} row(s) updated.`
      )
    } catch (error) {
      setServerError(errorMessage(error))
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        await onReload?.()
      }
    } finally {
      setImporting(false)
    }
  }

  return (
    <Modal
      open
      onClose={close}
      title="Import results"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={importing} className="w-full sm:w-auto">
            {report ? 'Close' : 'Cancel'}
          </Button>
          {!report && (
            <Button
              onClick={handleUpload}
              loading={importing}
              disabled={!file || Boolean(fileError)}
              className="w-full sm:w-auto"
            >
              {importing ? 'Uploading...' : 'Upload'}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {serverError && (
          <Alert tone="error" title="Import failed">
            <p>{serverError}</p>
          </Alert>
        )}

        <p>
          Allowed statuses in the file: Shortlisted, InRound, Rejected. Selected needs the Select action
          (it needs an offer type).
        </p>

        <div>
          <Button variant="secondary" onClick={downloadTemplate} disabled={importing} className="w-full sm:w-auto">
            Download template
          </Button>
        </div>

        <FileInput
          label="CSV file"
          accept=".csv,text/csv"
          file={file}
          onChange={handleFileChange}
          disabled={importing}
          error={fileError || undefined}
          hint="UTF-8 CSV, at most 1 MB and 200 data rows."
        />

        {report && (
          <div className="flex flex-col gap-3">
            <Alert tone={report.failed > 0 ? 'warning' : 'success'} title="Import result">
              <ul className="list-inside list-disc">
                <li>Total: {report.total}</li>
                <li>Succeeded: {report.succeeded}</li>
                <li>Failed: {report.failed}</li>
              </ul>
            </Alert>
            {report.errors?.length > 0 && (
              <div className="max-h-64 min-h-0 overflow-y-auto">
                <Table
                  label="Import errors"
                  columns={errorColumns}
                  rows={report.errors}
                  rowKey={(row) => `${row.line}-${row.enrollmentNo}-${row.message}`}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
