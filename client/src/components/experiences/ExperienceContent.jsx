import { useState } from 'react'
import { Badge, Button } from '../ui'

// Renders experience fields as JSX text only (D262). Never HTML or auto-links.

export function RoundsList({ rounds }) {
  if (!Array.isArray(rounds) || rounds.length === 0) {
    return <p className="text-sm text-gray-600">No rounds listed</p>
  }
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-900">
      {rounds.map((round, index) => (
        <li key={`${index}-${round}`} className="break-words">
          {round}
        </li>
      ))}
    </ol>
  )
}

export function TopicsBadges({ topics }) {
  if (!Array.isArray(topics) || topics.length === 0) {
    return <p className="text-sm text-gray-600">No topics listed</p>
  }
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Topics">
      {topics.map((topic) => (
        <li key={topic}>
          <Badge tone="blue" wrap>
            {topic}
          </Badge>
        </li>
      ))}
    </ul>
  )
}

export function TipsText({ tips, clipped = false }) {
  const text = tips == null || tips === '' ? '' : String(tips)
  const [expanded, setExpanded] = useState(false)

  if (!text) return <p className="text-sm text-gray-600">No tips</p>

  const needsClip = clipped && text.length > 280 && !expanded
  const shown = needsClip ? `${text.slice(0, 280)}…` : text

  return (
    <div className="min-w-0">
      <p className="whitespace-pre-line break-words text-sm text-gray-900">{shown}</p>
      {clipped && text.length > 280 && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </Button>
      )}
    </div>
  )
}

export function YearBadge({ year }) {
  return <Badge tone="grey">{String(year)}</Badge>
}
