import { useEffect, useId, useRef } from 'react'
import Button from './Button.jsx'
import { buttonClasses } from './buttonStyles.js'
import { labelClasses } from './fieldStyles.js'

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// onChange receives the chosen File, or null when cleared.
export default function FileInput({
  label,
  accept,
  file = null,
  onChange,
  error,
  hint,
  disabled = false,
  required = false,
  className = '',
}) {
  const id = useId()
  const labelId = `${id}-label`
  const fileId = `${id}-file`
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [file ? fileId : null, hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(' ')
  const inputRef = useRef(null)

  // The native input keeps its own value; reset it so choosing the same file again fires a change.
  useEffect(() => {
    if (!file && inputRef.current) inputRef.current.value = ''
  }, [file])

  function handleChange(event) {
    onChange?.(event.target.files?.[0] ?? null)
  }

  function handleClear() {
    if (inputRef.current) {
      inputRef.current.value = ''
      inputRef.current.focus()
    }
    onChange?.(null)
  }

  let borderClasses = error ? 'border-danger bg-danger-tint/40' : 'border-sand-border bg-surface'
  if (!error && !disabled) borderClasses += ' hover:border-primary-500 hover:bg-primary-50/40'

  return (
    <div className={`min-w-0 ${className}`}>
      <span id={labelId} className={labelClasses}>
        {label}
        {required && (
          <span className="ml-0.5 text-danger" aria-hidden="true">
            *
          </span>
        )}
      </span>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className={`block min-w-0 flex-1 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            disabled={disabled}
            required={required}
            onChange={handleChange}
            aria-labelledby={labelId}
            aria-describedby={describedBy || undefined}
            aria-invalid={error ? true : undefined}
            className="peer sr-only"
          />
          <span
            className={`flex min-h-14 flex-col gap-3 rounded-md border-2 border-dashed p-3 sm:flex-row sm:items-center peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-600 peer-disabled:bg-primary-50 peer-disabled:opacity-70 ${borderClasses}`}
          >
            <span
              aria-hidden="true"
              className={buttonClasses({ variant: 'secondary', size: 'sm', link: true, className: 'shrink-0 self-start sm:self-auto' })}
            >
              {file ? 'Change file' : 'Choose file'}
            </span>
            {file ? (
              <span id={fileId} className="min-w-0 text-sm text-ink">
                <span className="font-medium break-all">{file.name}</span>{' '}
                <span className="whitespace-nowrap text-muted">({formatSize(file.size)})</span>
              </span>
            ) : (
              <span aria-hidden="true" className="text-sm text-muted">
                No file chosen
              </span>
            )}
          </span>
        </label>
        {file && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleClear}
            disabled={disabled}
            aria-label={`Clear ${file.name}`}
            className="self-start sm:self-auto"
          >
            Clear
          </Button>
        )}
      </div>
      {hint && (
        <p id={hintId} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
