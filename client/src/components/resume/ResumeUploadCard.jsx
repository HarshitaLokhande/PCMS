import { useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { uploadResume } from '../../api/resume.js'
import { Alert, Button, Card, FileInput } from '../ui'
import DeleteResumeDialog from './DeleteResumeDialog.jsx'

const MAX_PDF_BYTES = 2 * 1024 * 1024
const PRIVACY =
  'We read your resume to suggest skills. The PDF itself is not saved. We keep the text only to help you, and you can delete it any time.'

function fileProblem(file) {
  if (!file) return 'Choose a PDF file first.'
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'Choose a file that ends with .pdf.'
  if (file.size > MAX_PDF_BYTES) return 'This file is larger than 2 MB.'
  return ''
}

// D253, D264: PDF upload with client-side size and extension checks; server stays the authority.
export default function ResumeUploadCard({
  hasResume,
  resumeMeta,
  suggestedSkills,
  onUploadSuccess,
  onDeleted,
  skillInList,
  onAddSuggested,
}) {
  const [file, setFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  function handleFileChange(next) {
    setFile(next)
    setFileError('')
    setServerError('')
  }

  async function handleUpload() {
    if (busy) return
    const problem = fileProblem(file)
    if (problem) {
      setFileError(problem)
      return
    }
    setBusy(true)
    setFileError('')
    setServerError('')
    try {
      const result = await uploadResume(file)
      setFile(null)
      setBusy(false)
      onUploadSuccess(result)
    } catch (error) {
      setServerError(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <>
      <Card title="Upload resume">
        <p className="mb-4 text-sm text-gray-700">{PRIVACY}</p>
        {resumeMeta ? (
          <p className="mb-4 text-sm text-gray-800">
            Resume read on {resumeMeta.parsedAtLabel}. {resumeMeta.textLength} characters read.
          </p>
        ) : (
          <p className="mb-4 text-sm text-gray-600">No resume uploaded yet</p>
        )}
        <div className="flex flex-col gap-4">
          <FileInput
            label="PDF resume"
            accept=".pdf,application/pdf"
            file={file}
            onChange={handleFileChange}
            error={fileError}
            hint="PDF only, at most 2 MB."
            disabled={busy}
          />
          {serverError && (
            <Alert tone="error" title="Upload failed">
              {serverError}
            </Alert>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button
              onClick={handleUpload}
              disabled={busy || !file}
              className="min-h-10 w-full sm:w-auto"
            >
              {busy ? 'Uploading...' : 'Upload'}
            </Button>
            <Button
              variant="danger"
              onClick={() => setConfirmDelete(true)}
              disabled={busy || !hasResume}
              className="min-h-10 w-full sm:w-auto"
            >
              Delete my resume
            </Button>
          </div>
          {Array.isArray(suggestedSkills) && suggestedSkills.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium text-gray-900">
                We found {suggestedSkills.length} possible skills
              </p>
              <ul className="flex flex-wrap gap-2">
                {suggestedSkills.map((skill) => {
                  const added = skillInList(skill)
                  return (
                    <li key={skill}>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={added || busy}
                        onClick={() => onAddSuggested(skill)}
                        className="min-h-10"
                      >
                        {added ? `Added ${skill}` : `+ ${skill}`}
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      </Card>
      <DeleteResumeDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onDone={() => {
          setConfirmDelete(false)
          onDeleted()
        }}
      />
    </>
  )
}
