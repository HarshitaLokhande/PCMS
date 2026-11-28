import { useId } from 'react'
import { labelClasses } from './fieldStyles.js'

// onChange receives the chosen option's value.
export default function RadioGroup({
  legend,
  options = [],
  value,
  onChange,
  error,
  name,
  disabled = false,
  required = false,
  className = '',
}) {
  const id = useId()
  const groupName = name ?? `${id}-radio`
  const errorId = `${id}-error`

  const rowBase =
    'flex min-h-12 items-start gap-3 rounded-md border bg-surface px-3 py-3 ' +
    'has-checked:border-primary-600 has-checked:bg-primary-50 ' +
    'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-600 ' +
    'has-disabled:cursor-not-allowed has-disabled:bg-primary-50 has-disabled:opacity-70'
  const rowBorder = error ? 'border-danger' : 'border-sand-border'
  const rowHover = disabled ? '' : 'cursor-pointer hover:bg-primary-50'

  return (
    <fieldset
      className={`min-w-0 ${className}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? errorId : undefined}
    >
      <legend className={labelClasses}>
        {legend}
        {required && (
          <span className="ml-0.5 text-danger" aria-hidden="true">
            *
          </span>
        )}
      </legend>
      <div className="space-y-2">
        {options.map((option, index) => {
          const optionId = `${id}-option-${index}`
          const labelTextId = `${optionId}-label`
          const descriptionId = option.description ? `${optionId}-description` : undefined
          return (
            <label key={option.value} htmlFor={optionId} className={`${rowBase} ${rowBorder} ${rowHover}`}>
              <input
                id={optionId}
                type="radio"
                name={groupName}
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange?.(option.value)}
                disabled={disabled}
                required={required}
                aria-labelledby={labelTextId}
                aria-describedby={descriptionId}
                className="mt-0.5 size-5 shrink-0 accent-primary-700 focus:outline-none"
              />
              <span className="min-w-0">
                <span id={labelTextId} className="block text-base font-medium break-words text-ink">
                  {option.label}
                </span>
                {option.description && (
                  <span id={descriptionId} className="mt-0.5 block text-sm break-words text-muted">
                    {option.description}
                  </span>
                )}
              </span>
            </label>
          )
        })}
      </div>
      {error && (
        <p id={errorId} className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  )
}
