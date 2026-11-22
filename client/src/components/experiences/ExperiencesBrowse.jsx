import { useEffect, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listExperiences } from '../../api/experiences.js'
import { formatDate } from '../../utils/dates.js'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Pagination,
} from '../ui'
import { RoundsList, TipsText, TopicsBadges, YearBadge } from './ExperienceContent.jsx'

const PAGE_SIZE = 20
const COMPANY_WAIT_MS = 300
const EMPTY_MESSAGE = 'Nothing here yet'

function authorLine(item) {
  if (item.authorName) return `Shared by ${item.authorName}`
  return 'Shared anonymously'
}

function BrowseCard({ item }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words text-gray-900">{item.company}</p>
          <p className="text-sm break-words text-gray-700">{item.role}</p>
        </div>
        <YearBadge year={item.year} />
      </div>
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
      <p className="mt-3 text-sm text-gray-600">{authorLine(item)}</p>
      <p className="text-sm text-gray-600">{formatDate(item.createdAt)}</p>
    </Card>
  )
}

// Student browse of approved experiences (EXP-3, EXP-4 / D250, D110).
export default function ExperiencesBrowse() {
  const [companyInput, setCompanyInput] = useState('')
  const [company, setCompany] = useState('')
  const [yearInput, setYearInput] = useState('')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })

  useEffect(() => {
    const timer = setTimeout(() => {
      setCompany(companyInput.trim().slice(0, 100))
    }, COMPANY_WAIT_MS)
    return () => clearTimeout(timer)
  }, [companyInput])

  const year =
    yearInput.trim() === '' || !/^\d+$/.test(yearInput.trim()) ? '' : Number(yearInput.trim())
  const filterKey = `${company}|${year === '' ? '' : year}`
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    const params = { page, limit: PAGE_SIZE }
    if (company) params.company = company
    if (year !== '') params.year = year
    listExperiences(params, { signal: controller.signal })
      .then(({ items, meta }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, meta, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [company, year, page, requestKey])

  const loading = result.key !== requestKey

  function setPage(next) {
    setPageState({ filterKey, page: next })
  }

  function clearFilters() {
    setCompanyInput('')
    setCompany('')
    setYearInput('')
  }

  function reload() {
    setReloadKey((key) => key + 1)
  }

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading experiences..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load experiences">
        <p>{result.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={reload}>
          Retry
        </Button>
      </Alert>
    )
  } else if (result.items.length === 0) {
    body = (
      <Card>
        <EmptyState title={EMPTY_MESSAGE} />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Interview experiences" className="grid grid-cols-1 gap-4">
          {result.items.map((item) => (
            <li key={item.id} className="min-w-0">
              <BrowseCard item={item} />
            </li>
          ))}
        </ul>
        {result.meta && (
          <Pagination
            label="Experiences pages"
            page={result.meta.page}
            limit={result.meta.limit}
            total={result.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_10rem_auto] md:items-end">
        <Input
          label="Company"
          value={companyInput}
          onChange={(event) => setCompanyInput(event.target.value.slice(0, 100))}
          autoComplete="off"
          maxLength={100}
        />
        <Input
          label="Year"
          type="text"
          inputMode="numeric"
          value={yearInput}
          onChange={(event) => setYearInput(event.target.value.replace(/[^\d]/g, '').slice(0, 4))}
          autoComplete="off"
        />
        <Button variant="secondary" onClick={clearFilters} className="w-full md:w-auto">
          Clear
        </Button>
      </div>
      {body}
    </div>
  )
}
