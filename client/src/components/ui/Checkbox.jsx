import { useId } from 'react'

// onChange receives the new checked value.
export default function Checkbox({ label, description, checked = false, onChange, error, disabled = false, className = '' }) {
  const id = useId()
  const descriptionId = description ? `${id}-description` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [descriptionId, errorId].filter(Boolean).join(' ')

  const rowClasses =
    'flex min-h-12 items-start gap-3 rounded-md border bg-surface px-3 py-3 ' +
    'has-checked:border-primary-600 has-checked:bg-primary-50 ' +
    'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-600 ' +
    'has-disabled:cursor-not-allowed has-disabled:bg-primary-50 has-disabled:opacity-70'
  const border = error ? 'border-danger' : 'border-sand-border'
  const hover = disabled ? '' : 'cursor-pointer hover:bg-primary-50'

  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={`${rowClasses} ${border} ${hover}`}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange?.(event.target.checked)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className="mt-0.5 size-5 shrink-0 accent-primary-700 focus:outline-none"
        />
        <span className="min-w-0">
          <span className="block text-base font-medium break-words text-ink">{label}</span>
          {description && (
            <span id={descriptionId} className="mt-0.5 block text-sm break-words text-muted">
              {description}
            </span>
          )}
        </span>
      </label>
      {error && (
        <p id={errorId} className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
