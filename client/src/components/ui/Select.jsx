import { useId } from 'react'
import { fieldClasses, labelClasses } from './fieldStyles.js'

export default function Select({
  label,
  options = [],
  placeholder,
  error,
  className = '',
  ref,
  ...props
}) {
  const id = useId()
  const errorId = `${id}-error`

  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={labelClasses}>
        {label}
        {props.required && (
          <span className="ml-0.5 text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <select
        {...props}
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={fieldClasses(Boolean(error))}
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
