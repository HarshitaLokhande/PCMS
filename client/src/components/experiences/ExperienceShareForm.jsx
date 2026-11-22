import { useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { submitExperience } from '../../api/experiences.js'
import { Alert, Button, Card, Checkbox, Input, TagInput, Textarea } from '../ui'
import { PLAIN_TEXT_ONLY, cleanLine, cleanText, looksLikeMarkup } from './plainText.js'

const TIPS_MAX = 2000
const ROUNDS_MAX = 10
const TOPICS_MAX = 20
const MAX_YEAR = () => new Date().getFullYear() + 1

function emptyForm() {
  return {
    company: '',
    role: '',
    year: String(new Date().getFullYear()),
    rounds: [''],
    topics: [],
    tips: '',
    showName: false,
  }
}

function lineError(value, min, max, label) {
  const cleaned = cleanLine(value)
  if (looksLikeMarkup(cleaned)) return PLAIN_TEXT_ONLY
  if (cleaned.length < min || cleaned.length > max) {
    return `${label} must be between ${min} and ${max} characters`
  }
  return ''
}

function validateForm(form) {
  const errors = {}
  const company = lineError(form.company, 1, 100, 'Company')
  if (company) errors.company = company
  const role = lineError(form.role, 1, 100, 'Role')
  if (role) errors.role = role

  const yearText = String(form.year).trim()
  const year = Number(yearText)
  const maxYear = MAX_YEAR()
  if (!/^\d+$/.test(yearText) || year < 2000 || year > maxYear) {
    errors.year = `Year must be a whole number from 2000 to ${maxYear}`
  }

  const rounds = form.rounds.map(cleanLine).filter(Boolean)
  if (rounds.length > ROUNDS_MAX) errors.rounds = `You can add at most ${ROUNDS_MAX} rounds`
  else {
    for (const round of rounds) {
      if (looksLikeMarkup(round)) {
        errors.rounds = PLAIN_TEXT_ONLY
        break
      }
      if (round.length < 1 || round.length > 100) {
        errors.rounds = 'Each round must be between 1 and 100 characters'
        break
      }
    }
  }

  if (form.topics.length > TOPICS_MAX) errors.topics = `You can add at most ${TOPICS_MAX} topics`
  else {
    for (const topic of form.topics) {
      const cleaned = cleanLine(topic)
      if (looksLikeMarkup(cleaned)) {
        errors.topics = PLAIN_TEXT_ONLY
        break
      }
      if (cleaned.length < 1 || cleaned.length > 50) {
        errors.topics = 'Each topic must be between 1 and 50 characters'
        break
      }
    }
  }

  const tips = cleanText(form.tips)
  if (tips) {
    if (looksLikeMarkup(tips)) errors.tips = PLAIN_TEXT_ONLY
    else if (tips.length > TIPS_MAX) errors.tips = `Must be at most ${TIPS_MAX} characters`
  }

  if (Object.keys(errors).length > 0) return { errors, payload: null }
  return { errors, payload: buildPayload(form, year) }
}

function buildPayload(form, year) {
  const payload = {
    company: cleanLine(form.company),
    role: cleanLine(form.role),
    year,
    rounds: form.rounds.map(cleanLine).filter(Boolean),
    topics: form.topics.map(cleanLine).filter(Boolean),
    anonymous: !form.showName,
  }
  const tips = cleanText(form.tips)
  if (tips) payload.tips = tips
  return payload
}

// Student share form (EXP-1 / D250, D262).
export default function ExperienceShareForm({ onSubmitted }) {
  const [form, setForm] = useState(emptyForm)
  const [checked, setChecked] = useState(false)
  const [localErrors, setLocalErrors] = useState({})
  const [serverErrors, setServerErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [success, setSuccess] = useState(false)
  const [busy, setBusy] = useState(false)

  function patch(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function setRound(index, value) {
    setForm((current) => {
      const rounds = [...current.rounds]
      rounds[index] = value
      return { ...current, rounds }
    })
  }

  function addRound() {
    setForm((current) => {
      if (current.rounds.length >= ROUNDS_MAX) return current
      return { ...current, rounds: [...current.rounds, ''] }
    })
  }

  function removeRound(index) {
    setForm((current) => {
      if (current.rounds.length <= 1) return { ...current, rounds: [''] }
      return { ...current, rounds: current.rounds.filter((_, i) => i !== index) }
    })
  }

  function resetForm() {
    setForm(emptyForm())
    setChecked(false)
    setLocalErrors({})
    setServerErrors({})
    setFailure('')
    setSuccess(false)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setChecked(true)
    const { errors, payload } = validateForm(form)
    setLocalErrors(errors)
    setServerErrors({})
    setFailure('')
    if (!payload || Object.keys(errors).length > 0) return

    setBusy(true)
    try {
      await submitExperience(payload)
      setSuccess(true)
      setForm(emptyForm())
      setChecked(false)
      setLocalErrors({})
      onSubmitted?.()
    } catch (error) {
      const fields = fieldErrors(error)
      setServerErrors(fields)
      setFailure(errorMessage(error))
      if (error instanceof ApiError && error.status === 409) {
        // Keep the form; show the server message (five Pending entries).
      }
    } finally {
      setBusy(false)
    }
  }

  if (success) {
    return (
      <Card>
        <Alert tone="success" title="Thank you. A moderator will review it first." />
        <Button className="mt-4 w-full sm:w-auto" onClick={resetForm}>
          Add another
        </Button>
      </Card>
    )
  }

  const errors = { ...localErrors, ...serverErrors }
  const show = (field) => (checked && localErrors[field]) || serverErrors[field] || undefined

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {failure && (
          <Alert tone="error" title="Could not submit">
            <p>{failure}</p>
          </Alert>
        )}
        <Input
          label="Company"
          required
          value={form.company}
          onChange={(event) => patch('company', event.target.value)}
          disabled={busy}
          maxLength={100}
          error={show('company')}
          autoComplete="organization"
        />
        <Input
          label="Role"
          required
          value={form.role}
          onChange={(event) => patch('role', event.target.value)}
          disabled={busy}
          maxLength={100}
          error={show('role')}
          autoComplete="off"
        />
        <Input
          label="Year"
          required
          type="text"
          inputMode="numeric"
          value={form.year}
          onChange={(event) => patch('year', event.target.value.replace(/[^\d]/g, '').slice(0, 4))}
          disabled={busy}
          error={show('year')}
          autoComplete="off"
        />
        <fieldset className="min-w-0">
          <legend className="mb-1 text-sm font-medium text-gray-800">Rounds</legend>
          <div className="flex flex-col gap-2">
            {form.rounds.map((round, index) => (
              <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <Input
                  label={`Round ${index + 1}`}
                  value={round}
                  onChange={(event) => setRound(index, event.target.value)}
                  disabled={busy}
                  maxLength={100}
                  className="flex-1"
                  autoComplete="off"
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => removeRound(index)}
                  disabled={busy}
                  className="w-full sm:mt-6 sm:w-auto"
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
          {show('rounds') && <p className="mt-1 text-sm text-red-700">{errors.rounds}</p>}
          <Button
            type="button"
            variant="secondary"
            onClick={addRound}
            disabled={busy || form.rounds.length >= ROUNDS_MAX}
            className="mt-2 w-full sm:w-auto"
          >
            Add round
          </Button>
        </fieldset>
        <TagInput
          label="Topics"
          values={form.topics}
          onChange={(topics) => patch('topics', topics)}
          max={TOPICS_MAX}
          maxLength={50}
          disabled={busy}
          error={show('topics')}
          hint="Up to 20 topics, each up to 50 characters"
        />
        <Textarea
          label="Tips"
          rows={5}
          maxLength={TIPS_MAX}
          value={form.tips}
          onChange={(event) => patch('tips', event.target.value.slice(0, TIPS_MAX))}
          disabled={busy}
          error={show('tips')}
          hint={`${form.tips.length}/${TIPS_MAX}`}
        />
        <Checkbox
          label="Show my name with this experience"
          checked={form.showName}
          onChange={(value) => patch('showName', value)}
          disabled={busy}
          description="Leave unchecked to share anonymously."
        />
        <Button type="submit" loading={busy} disabled={busy} className="w-full sm:w-auto">
          {busy ? 'Submitting...' : 'Submit for review'}
        </Button>
      </form>
    </Card>
  )
}
