import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { getResume } from '../api/resume.js'
import ResumeMatchCard from '../components/resume/ResumeMatchCard.jsx'
import ResumeSkillsCard from '../components/resume/ResumeSkillsCard.jsx'
import ResumeUploadCard from '../components/resume/ResumeUploadCard.jsx'
import { Alert, LoadingState, PageHeader } from '../components/ui'
import { formatDateTime } from '../utils/dates.js'

const TITLE = 'Resume and skills'

// RES-1 to RES-4 / UC-47 / synopsis 12.1 / D253 to D255, D264.
export default function ResumePage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [skills, setSkills] = useState([])
  const [savedSkills, setSavedSkills] = useState([])
  const [resume, setResume] = useState(null)
  const [suggestedSkills, setSuggestedSkills] = useState([])
  const [skillsVersion, setSkillsVersion] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    getResume({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        const nextSkills = Array.isArray(data?.skills) ? data.skills : []
        setSkills(nextSkills)
        setSavedSkills(nextSkills)
        setResume(data?.resume ?? null)
        setLoading(false)
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return
        setError(errorMessage(err))
        setLoading(false)
      })
    return () => controller.abort()
  }, [reloadKey])

  function skillInList(skill) {
    return skills.some((existing) => existing.toLowerCase() === skill.toLowerCase())
  }

  function addSuggested(skill) {
    if (skillInList(skill) || skills.length >= 50) return
    setSkills((previous) => [...previous, skill])
  }

  function handleUploadSuccess(result) {
    setResume({
      parsedAt: result.parsedAt,
      textLength: result.textLength,
    })
    setSuggestedSkills(Array.isArray(result.suggestedSkills) ? result.suggestedSkills : [])
  }

  function handleDeleted() {
    setResume(null)
    setSuggestedSkills([])
    setReloadKey((key) => key + 1)
  }

  function handleSkillsSaved(nextSkills) {
    setSkills(nextSkills)
    setSavedSkills(nextSkills)
    setSkillsVersion((value) => value + 1)
  }

  const resumeMeta = resume
    ? {
        parsedAtLabel: formatDateTime(resume.parsedAt),
        textLength: resume.textLength,
      }
    : null

  return (
    <>
      <PageHeader title={TITLE} />
      {loading && <LoadingState label="Loading resume..." />}
      {!loading && error && (
        <Alert tone="error" title="Could not load resume">
          {error}
        </Alert>
      )}
      {!loading && !error && (
        <div className="flex flex-col gap-6">
          <ResumeUploadCard
            hasResume={Boolean(resume)}
            resumeMeta={resumeMeta}
            suggestedSkills={suggestedSkills}
            onUploadSuccess={handleUploadSuccess}
            onDeleted={handleDeleted}
            skillInList={skillInList}
            onAddSuggested={addSuggested}
          />
          <ResumeSkillsCard
            skills={skills}
            savedSkills={savedSkills}
            onSkillsChange={setSkills}
            onSaved={handleSkillsSaved}
          />
          <ResumeMatchCard skillsVersion={skillsVersion} />
        </div>
      )}
    </>
  )
}
