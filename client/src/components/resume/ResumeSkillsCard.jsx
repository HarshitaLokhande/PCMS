import { useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { saveSkills } from '../../api/resume.js'
import { looksLikeMarkup, PLAIN_TEXT_ONLY } from '../experiences/plainText.js'
import { Alert, Button, Card, TagInput } from '../ui'

const MAX_SKILLS = 50
const MAX_SKILL_LENGTH = 50
const NOTE =
  'Skills are used only for the job match below. Changing them does not change your verification.'

function sameSkills(a, b) {
  if (a.length !== b.length) return false
  return a.every((skill, index) => skill === b[index])
}

// D254, D264: confirmed skills via TagInput; plain-text check before accepting a new tag.
export default function ResumeSkillsCard({ skills, savedSkills, onSkillsChange, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [tagError, setTagError] = useState('')
  const [serverError, setServerError] = useState('')
  const [success, setSuccess] = useState('')

  const dirty = !sameSkills(skills, savedSkills)

  function handleChange(next) {
    const added = next.filter(
      (skill) => !skills.some((existing) => existing.toLowerCase() === skill.toLowerCase())
    )
    for (const skill of added) {
      if (looksLikeMarkup(skill)) {
        setTagError(PLAIN_TEXT_ONLY)
        return
      }
      if (skill.length < 1 || skill.length > MAX_SKILL_LENGTH) {
        setTagError(`Each skill must be between 1 and ${MAX_SKILL_LENGTH} characters.`)
        return
      }
    }
    setTagError('')
    setServerError('')
    setSuccess('')
    onSkillsChange(next)
  }

  async function handleSave() {
    if (busy || !dirty) return
    for (const skill of skills) {
      if (looksLikeMarkup(skill)) {
        setTagError(PLAIN_TEXT_ONLY)
        return
      }
    }
    setBusy(true)
    setServerError('')
    setSuccess('')
    try {
      const result = await saveSkills(skills)
      setBusy(false)
      onSaved(result.skills ?? [])
      setSuccess('Skills saved.')
    } catch (error) {
      setServerError(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <Card title="Skills">
      <div className="flex flex-col gap-4">
        <TagInput
          label="Confirmed skills"
          values={skills}
          onChange={handleChange}
          max={MAX_SKILLS}
          maxLength={MAX_SKILL_LENGTH}
          hint={`Up to ${MAX_SKILLS} skills, each 1 to ${MAX_SKILL_LENGTH} characters.`}
          error={tagError}
          disabled={busy}
        />
        <p className="text-sm text-gray-700">{NOTE}</p>
        {serverError && (
          <Alert tone="error" title="Could not save skills">
            {serverError}
          </Alert>
        )}
        {success && (
          <Alert tone="success" title="Saved">
            {success}
          </Alert>
        )}
        <Button
          onClick={handleSave}
          disabled={busy || !dirty}
          className="min-h-10 w-full sm:w-auto"
        >
          {busy ? 'Saving...' : 'Save skills'}
        </Button>
      </div>
    </Card>
  )
}
