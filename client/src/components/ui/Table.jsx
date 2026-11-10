import EmptyState from './EmptyState.jsx'
import LoadingState from './LoadingState.jsx'

function keyFor(row, rowKey, index) {
  if (typeof rowKey === 'function') return rowKey(row)
  if (rowKey) return row[rowKey]
  return index
}

export default function Table({
  columns = [],
  rows = [],
  rowKey,
  loading = false,
  emptyMessage = 'Nothing here yet',
  label,
}) {
  const frame = 'w-full min-w-0 rounded-lg border border-gray-200 bg-white'

  if (loading) {
    return (
      <div className={frame}>
        <LoadingState />
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <div className={frame}>
        <EmptyState title={emptyMessage} />
      </div>
    )
  }

  // relative keeps absolutely positioned content (such as sr-only text) inside the scroll area.
  return (
    <div
      role="region"
      aria-label={label ?? 'Table'}
      tabIndex={0}
      className={`${frame} relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600`}
    >
      <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
        <thead className="bg-gray-50">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="px-4 py-3 font-semibold whitespace-nowrap text-gray-700"
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row, index) => (
            <tr key={keyFor(row, rowKey, index)} className="hover:bg-gray-50">
              {columns.map((column) => (
                <td key={column.key} className="px-4 py-3 whitespace-nowrap text-gray-900">
                  {column.render ? column.render(row) : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
