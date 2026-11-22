import { useEffect, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listMyExperiences } from '../../api/experiences.js'
import { formatDate } from '../../utils/dates.js'
import { Alert, Button, Card, EmptyState, LoadingState } from '../ui'
import { RoundsList, TipsText, TopicsBadges, YearBadge } from './ExperienceContent.jsx'
import ExperienceStatusBadge from './ExperienceStatusBadge.jsx'

const EMPTY_MESSAGE = 'Nothing here yet'

function MineCard({ item }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words text-gray-900">{item.company}</p>
          <p className="text-sm break-words text-gray-700">{item.role}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <YearBadge year={item.year} />
          <ExperienceStatusBadge status={item.moderationStatus} />
        </div>
      </div>
      <p className="mt-2 text-sm text-gray-700">
        {item.anonymous ? 'Shared anonymously' : 'Shared with your name'}
      </p>
      <div className="mt-3 min-w-0">
        <p className="mb-1 text-sm font-medium text-gray-800">Rounds</p>
        <RoundsList rounds={item.rounds} />
      </div>
      <div className="mt-3 min-w-0">
        <p className="mb-1 text-sm font-medium text-gray-800">Topics</p>
        <TopicsBadges topics={item.topics} />
      </div>
      {item.tips != null && item.tips !== '' && (
        <div className="mt-3 min-w-0">
          <p className="mb-1 text-sm font-medium text-gray-800">Tips</p>
          <TipsText tips={item.tips} />
        </div>
      )}
      <p className="mt-3 text-sm text-gray-600">{formatDate(item.createdAt)}</p>
    </Card>
  )
}

// Student's own submissions with status (EXP-1 / D250, D262).
export default function MyExperiences({ refreshKey = 0, onCount }) {
  const [result, setResult] = useState({ key: null, items: [], error: '' })
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = `${refreshKey}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listMyExperiences({ signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, error: '' })
        onCount?.(items.length)
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [requestKey, onCount])

  const loading = result.key !== requestKey

  function reload() {
    setReloadKey((key) => key + 1)
  }

  if (loading) {
    return (
      <Card>
        <LoadingState text="Loading your entries..." />
      </Card>
    )
  }

  if (result.error) {
    return (
      <Alert tone="error" title="Could not load your entries">
        <p>{result.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={reload}>
          Retry
        </Button>
      </Alert>
    )
  }

  if (result.items.length === 0) {
    return (
      <Card>
        <EmptyState title={EMPTY_MESSAGE} />
      </Card>
    )
  }

  return (
    <ul aria-label="My experience entries" className="grid grid-cols-1 gap-4">
      {result.items.map((item) => (
        <li key={item.id} className="min-w-0">
          <MineCard item={item} />
        </li>
      ))}
    </ul>
  )
}
