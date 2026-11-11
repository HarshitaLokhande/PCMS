import { useState } from 'react'
import Badge from './Badge.jsx'
import Button from './Button.jsx'
import Input from './Input.jsx'

function RemoveIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true" focusable="false">
      <path d="M5.28 4.22a.75.75 0 0 0-1.06 1.06L8.94 10l-4.72 4.72a.75.75 0 1 0 1.06 1.06L10 11.06l4.72 4.72a.75.75 0 1 0 1.06-1.06L11.06 10l4.72-4.72a.75.75 0 0 0-1.06-1.06L10 8.94 5.28 4.22Z" />
    </svg>
  )
}

const EMPTY_MESSAGE = 'Type a value first.'

function refusal(value, next, { max, maxLength }) {
  if (maxLength && value.length > maxLength) return `Each entry can be at most ${maxLength} characters.`
  if (next.some((existing) => existing.toLowerCase() === value.toLowerCase())) return `"${value}" is already added.`
  if (max && next.length >= max) return `You can add at most ${max}.`
  return ''
}

// Adds each piece in turn; stops at the first refused piece and returns its message and the unused pieces.
function addPieces(current, pieces, limits) {
  const next = [...current]
  for (let index = 0; index < pieces.length; index += 1) {
    const value = pieces[index].trim()
    if (!value) continue
    const message = refusal(value, next, limits)
    if (message) return { values: next, message, unused: pieces.slice(index) }
    next.push(value)
  }
  return { values: next, message: '', unused: [] }
}

// Enter or a comma adds the typed text as a chip; leaving the field adds a half-typed value too.
export default function TagInput({
  label,
  values = [],
  onChange,
  max,
  maxLength,
  hint,
  error,
  disabled = false,
  placeholder = 'Type and press Enter',
  className = '',
}) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')

  // A refused piece stays in the field together with anything typed after it.
  function commit(pieces, restAfter = '') {
    const nonEmpty = pieces.filter((piece) => piece.trim())
    if (nonEmpty.length === 0) {
      setText(restAfter)
      setMessage(EMPTY_MESSAGE)
      return
    }
    const result = addPieces(values, nonEmpty, { max, maxLength })
    if (result.values.length !== values.length) onChange?.(result.values)
    setMessage(result.message)
    setText(result.message ? [...result.unused, restAfter].filter(Boolean).join(',') : restAfter)
  }

  function handleChange(event) {
    const value = event.target.value
    if (!value.includes(',')) {
      setText(value)
      if (message) setMessage('')
      return
    }
    const pieces = value.split(',')
    const last = pieces.pop()
    commit(pieces, last)
  }

  function handleKeyDown(event) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    commit([text])
  }

  function handleBlur() {
    if (text.trim()) commit([text])
  }

  function remove(value) {
    onChange?.(values.filter((existing) => existing !== value))
    setMessage('')
  }

  const count = max ? `${values.length} of ${max} added` : `${values.length} added`

  return (
    <div className={`min-w-0 ${className}`}>
      <Input
        label={label}
        value={text}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        hint={hint}
        error={message || error}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="done"
      />
      <p className="mt-1 text-sm text-gray-600" aria-live="polite">
        {count}
      </p>
      {values.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={`${label} added`}>
          {values.map((value) => (
            <li key={value} className="flex max-w-full min-w-0 items-center gap-1">
              <Badge tone="blue" wrap>
                {value}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                onClick={() => remove(value)}
                disabled={disabled}
                aria-label={`Remove ${value}`}
              >
                <RemoveIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
