import { Card, Table } from '../ui'
import ExternalLink from '../students/ExternalLink.jsx'
import { formatDateTime } from '../../utils/dates.js'

function Wrap({ children }) {
  return <div className="w-40 whitespace-normal break-words md:w-56">{children}</div>
}

function SessionCard({ session }) {
  return (
    <Card>
      <h2 className="text-base font-semibold break-words text-gray-900">{session.title}</h2>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div>
          <dt className="text-gray-600">Date and time</dt>
          <dd className="text-gray-900">
            {formatDateTime(session.schedule?.start)} – {formatDateTime(session.schedule?.end)}
          </dd>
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
          <dt className="text-gray-600">Registered in your scope</dt>
          <dd className="text-gray-900">{session.registeredCount ?? 0}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Attended in your scope</dt>
          <dd className="text-gray-900">{session.attendedCount ?? 0}</dd>
        </div>
      </dl>
    </Card>
  )
}

// D260, D265: PO summary only; never calls getSession.
export default function PoSessionsView({ items }) {
  const columns = [
    {
      key: 'title',
      header: 'Title',
      render: (row) => <Wrap>{row.title}</Wrap>,
    },
    {
      key: 'when',
      header: 'Date and time',
      render: (row) => (
        <Wrap>
          {formatDateTime(row.schedule?.start)} – {formatDateTime(row.schedule?.end)}
        </Wrap>
      ),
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
      header: 'Registered in your scope',
      render: (row) => row.registeredCount ?? 0,
    },
    {
      key: 'attended',
      header: 'Attended in your scope',
      render: (row) => row.attendedCount ?? 0,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-gray-700">Counts include only students in your scope</p>
      <div className="hidden md:block">
        <div className="overflow-x-auto">
          <Table columns={columns} rows={items} rowKey="id" emptyMessage="Nothing here yet" />
        </div>
      </div>
      <div className="flex flex-col gap-4 md:hidden">
        {items.length === 0 ? (
          <p className="text-sm text-gray-600">Nothing here yet</p>
        ) : (
          items.map((session) => <SessionCard key={session.id} session={session} />)
        )}
      </div>
    </div>
  )
}
