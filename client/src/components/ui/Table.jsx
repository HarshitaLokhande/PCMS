import { Fragment } from 'react'
import EmptyState from './EmptyState.jsx'
import LoadingState from './LoadingState.jsx'

function keyFor(row, rowKey, index) {
  if (typeof rowKey === 'function') return rowKey(row)
  if (rowKey) return row[rowKey]
  return index
}

function DataRow({ row, columns }) {
  return (
    <tr className="hover:bg-primary-50">
      {columns.map((column) => (
        <td key={column.key} className="px-4 py-3 whitespace-nowrap text-ink">
          {column.render ? column.render(row) : row[column.key]}
        </td>
      ))}
    </tr>
  )
}

export default function Table({
  columns = [],
  rows = [],
  groups,
  rowKey,
  loading = false,
  emptyMessage = 'Nothing here yet',
  label,
}) {
  const frame = 'w-full min-w-0 rounded-lg border border-sand-border bg-surface'
  const hasGroups = Array.isArray(groups)
  const isEmpty = hasGroups
    ? groups.every((group) => !group.rows || group.rows.length === 0)
    : rows.length === 0

  if (loading) {
    return (
      <div className={frame}>
        <LoadingState />
      </div>
    )
  }

  if (isEmpty) {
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
      className={`${frame} relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600`}
    >
      <table className="min-w-full divide-y divide-sand-border text-left text-sm">
        <thead className="bg-primary-200">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="px-4 py-3 font-semibold whitespace-nowrap text-ink"
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-primary-100">
          {hasGroups
            ? groups.map((group) => (
                <Fragment key={group.key}>
                  <tr>
                    <th
                      colSpan={columns.length}
                      scope="colgroup"
                      className="bg-primary-200 px-4 py-3 text-left text-sm font-semibold break-words whitespace-normal text-ink"
                    >
                      {group.title}
                    </th>
                  </tr>
                  {group.rows.map((row, index) => (
                    <DataRow key={keyFor(row, rowKey, index)} row={row} columns={columns} />
                  ))}
                </Fragment>
              ))
            : rows.map((row, index) => (
                <DataRow key={keyFor(row, rowKey, index)} row={row} columns={columns} />
              ))}
        </tbody>
      </table>
    </div>
  )
}
