import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listDrives } from '../../api/drives.js'
import { matchDrive } from '../../api/resume.js'
import { Alert, Badge, Card, EmptyState, LoadingState, Select } from '../ui'

const DISCLAIMER = 'Job match is only a preparation aid. It never affects eligibility.'
const DRIVE_LIMIT = 50

function driveLabel(drive) {
  const company = drive.company?.name || 'Company'
  const role = drive.roleTitle || 'Role'
  return `${company} - ${role}`
}

// D255, D264, D110: match against a selected drive; a changed selection cancels the previous request.
export default function ResumeMatchCard({ skillsVersion }) {
  const [drives, setDrives] = useState([])
  const [drivesLoading, setDrivesLoading] = useState(true)
  const [drivesError, setDrivesError] = useState('')
  const [driveId, setDriveId] = useState('')
  const [matchLoading, setMatchLoading] = useState(false)
  const [matchError, setMatchError] = useState('')
  const [match, setMatch] = useState(null)
  const matchRequestRef = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    setDrivesLoading(true)
    setDrivesError('')
    listDrives({ page: 1, limit: DRIVE_LIMIT }, { signal: controller.signal })
      .then(({ items }) => {
        if (controller.signal.aborted) return
        setDrives(items)
        setDrivesLoading(false)
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setDrivesError(errorMessage(error))
        setDrivesLoading(false)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!driveId) {
      setMatch(null)
      setMatchError('')
      setMatchLoading(false)
      return undefined
    }

    const controller = new AbortController()
    const requestId = ++matchRequestRef.current
    setMatchLoading(true)
    setMatchError('')
    setMatch(null)

    matchDrive(driveId, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || requestId !== matchRequestRef.current) return
        setMatch(data)
        setMatchLoading(false)
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        if (requestId !== matchRequestRef.current) return
        setMatchError(errorMessage(error))
        setMatch(null)
        setMatchLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [driveId, skillsVersion])

  const driveOptions = [
    { value: '', label: 'Choose a drive' },
    ...drives.map((drive) => ({ value: drive.id, label: driveLabel(drive) })),
  ]

  return (
    <Card title="Job match">
      <p className="mb-4 text-sm text-gray-700">{DISCLAIMER}</p>
      {drivesLoading && <LoadingState label="Loading drives..." />}
      {!drivesLoading && drivesError && (
        <Alert tone="error" title="Could not load drives">
          {drivesError}
        </Alert>
      )}
      {!drivesLoading && !drivesError && drives.length === 0 && (
        <EmptyState message="No drives to match yet" />
      )}
      {!drivesLoading && !drivesError && drives.length > 0 && (
        <div className="flex flex-col gap-4">
          <Select
            label="Drive"
            value={driveId}
            onChange={(event) => setDriveId(event.target.value)}
            options={driveOptions}
          />
          {matchLoading && <LoadingState label="Matching skills..." />}
          {!matchLoading && matchError && (
            <Alert tone="error" title="Could not match">
              {matchError}
            </Alert>
          )}
          {!matchLoading && match && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-gray-800">
                Required skills: {match.required?.length ?? 0}
              </p>
              {match.matchPercent === null ? (
                <p className="text-sm text-gray-800">This drive lists no required skills</p>
              ) : (
                <p className="text-sm font-medium text-gray-900">Match: {match.matchPercent}%</p>
              )}
              <div>
                <p className="mb-2 text-sm font-medium text-gray-900">Matched</p>
                {(match.matched ?? []).length === 0 ? (
                  <p className="text-sm text-gray-600">Nothing here yet</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {match.matched.map((skill) => (
                      <li key={skill}>
                        <Badge tone="green" wrap>
                          {skill}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="mb-2 text-sm font-medium text-gray-900">Missing</p>
                {(match.missing ?? []).length === 0 ? (
                  <p className="text-sm text-gray-600">Nothing here yet</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {match.missing.map((skill) => (
                      <li key={skill}>
                        <Badge tone="amber" wrap>
                          {skill}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
