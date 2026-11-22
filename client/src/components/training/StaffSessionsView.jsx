import { useState } from 'react'
import ExternalLink from '../students/ExternalLink.jsx'
import { Button, Card, Table } from '../ui'
import { formatDateTime } from '../../utils/dates.js'
import AttendeesDialog from './AttendeesDialog.jsx'
import SessionFormDialog from './SessionFormDialog.jsx'
import { sessionEnded } from './sessionHelpers.js'

function Wrap({ children }) {
  return <div className="w-40 whitespace-normal break-words md:w-56">{children}</div>
}

function SessionCard({ session, onAttendees, onEdit }) {
  const ended = sessionEnded(session)
  return (
    <Card>
      <h2 className="text-base font-semibold break-words text-gray-900">{session.title}</h2>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div>
          <dt className="text-gray-600">Starts</dt>
          <dd className="text-gray-900">{formatDateTime(session.schedule?.start)}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Ends</dt>
          <dd className="text-gray-900">{formatDateTime(session.schedule?.end)}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Venue</dt>
          <dd>
            <ExternalLink href={session.venue}>{session.venue}</ExternalLink>
          </dd>
        </div>
        <div>
          <dt className="text-gray-600">Capacity</dt>
          <dd className="text-gray-900">{session.capacity}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Registered</dt>
          <dd className="text-gray-900">{session.registeredCount ?? 0}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Attended</dt>
          <dd className="text-gray-900">{session.attendedCount ?? 0}</dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          variant="secondary"
          onClick={() => onAttendees(session)}
          className="min-h-10 w-full sm:w-auto"
        >
          Attendees
        </Button>
        {!ended && (
          <Button onClick={() => onEdit(session)} className="min-h-10 w-full sm:w-auto">
            Edit
          </Button>
        )}
      </div>
    </Card>
  )
}

// D260, D265: admin and training list with create, edit and attendees.
export default function StaffSessionsView({ items, onChanged, onNotice }) {
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [attendeesFor, setAttendeesFor] = useState(null)

  const columns = [
    {
      key: 'title',
      header: 'Title',
      render: (row) => <Wrap>{row.title}</Wrap>,
    },
    {
      key: 'start',
      header: 'Starts',
      render: (row) => formatDateTime(row.schedule?.start),
    },
    {
      key: 'end',
      header: 'Ends',
      render: (row) => formatDateTime(row.schedule?.end),
    },
    {
      key: 'venue',
      header: 'Venue',
      render: (row) => (
        <Wrap>
          <ExternalLink href={row.venue}>{row.venue}</ExternalLink>
        </Wrap>
      ),
    },
    { key: 'capacity', header: 'Capacity', render: (row) => row.capacity },
    {
      key: 'registered',
      header: 'Registered',
      render: (row) => row.registeredCount ?? 0,
    },
    {
      key: 'attended',
      header: 'Attended',
      render: (row) => row.attendedCount ?? 0,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => {
        const ended = sessionEnded(row)
        return (
          <div className="flex w-28 flex-col gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setAttendeesFor(row)}
              className="w-full"
            >
              Attendees
            </Button>
            {!ended && (
              <Button size="sm" onClick={() => setEditing(row)} className="w-full">
                Edit
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button onClick={() => setCreating(true)} className="min-h-10 w-full sm:w-auto">
          Create session
        </Button>
      </div>
      <div className="hidden md:block">
        <div className="overflow-x-auto">
          <Table columns={columns} rows={items} rowKey="id" emptyMessage="Nothing here yet" />
        </div>
      </div>
      <div className="flex flex-col gap-4 md:hidden">
        {items.length === 0 ? (
          <p className="text-sm text-gray-600">Nothing here yet</p>
        ) : (
          items.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              onAttendees={setAttendeesFor}
              onEdit={setEditing}
            />
          ))
        )}
      </div>
      {creating && (
        <SessionFormDialog
          onClose={() => setCreating(false)}
          onDone={(message) => {
            setCreating(false)
            onNotice?.(message)
            onChanged?.()
          }}
        />
      )}
      {editing && (
        <SessionFormDialog
          session={editing}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null)
            onNotice?.(message)
            onChanged?.()
          }}
        />
      )}
      {attendeesFor && (
        <AttendeesDialog
          sessionId={attendeesFor.id}
          title={attendeesFor.title}
          onClose={() => {
            setAttendeesFor(null)
            onChanged?.()
          }}
        />
      )}
    </div>
  )
}
