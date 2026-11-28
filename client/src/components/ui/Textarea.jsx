import { useId } from 'react'
import { fieldClasses, labelClasses } from './fieldStyles.js'

export default function Textarea({ label, hint, error, className = '', rows = 4, ref, ...props }) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ')

  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={labelClasses}>
        {label}
        {props.required && (
          <span className="ml-0.5 text-danger" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <textarea
        {...props}
        ref={ref}
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`${fieldClasses(Boolean(error))} resize-y`}
      />
      {hint && (
        <p id={hintId} className="type-caption mt-1 text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="type-caption mt-1 text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
