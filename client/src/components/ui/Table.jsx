import { Fragment } from 'react'
import EmptyState from './EmptyState.jsx'
import LoadingState from './LoadingState.jsx'

function keyFor(row, rowKey, index) {
  if (typeof rowKey === 'function') return rowKey(row)
  if (rowKey) return row[rowKey]
  return index
}

function cellAlignClass(align) {
  if (align === 'right') return 'text-right tabular-nums'
  return 'text-left'
}

function DataRow({ row, columns }) {
  const selected = Boolean(row?.selected)
  const selectedClasses = selected
    ? 'bg-primary-50 border-l-4 border-l-accent-400'
    : 'border-l-4 border-l-transparent'

  return (
    <tr className={`group hover:bg-primary-50 ${selectedClasses}`}>
      {columns.map((column, columnIndex) => {
        const baseBg = selected ? 'bg-primary-50' : 'bg-surface'
        const sticky =
          columnIndex === 0
            ? `sticky left-0 z-[1] ${baseBg} group-hover:bg-primary-50`
            : ''
        return (
          <td
            key={column.key}
            className={`type-table-cell min-h-11 px-4 py-3 whitespace-nowrap text-ink ${cellAlignClass(column.align)} ${sticky}`}
          >
            {column.render ? column.render(row) : row[column.key]}
          </td>
        )
      })}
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
      <table className="min-w-full text-left">
        <thead className="bg-primary-100">
          <tr className="border-b border-sand-border">
            {columns.map((column, columnIndex) => (
              <th
                key={column.key}
                scope="col"
                className={`type-table-header px-4 py-3 whitespace-nowrap text-muted ${cellAlignClass(column.align)} ${
                  columnIndex === 0 ? 'sticky left-0 z-[2] bg-primary-100' : ''
                }`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-sand-border">
          {hasGroups
            ? groups.map((group) => (
                <Fragment key={group.key}>
                  <tr>
                    <th
                      colSpan={columns.length}
                      scope="colgroup"
                      className="type-heading bg-primary-100 px-4 py-3 text-left break-words whitespace-normal text-ink"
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
