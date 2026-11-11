import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listCompanies } from '../api/companies.js'
import CompanyForm from '../components/drives/CompanyForm.jsx'
import { Alert, Button, Input, Pagination, PageHeader, Table } from '../components/ui'

const TITLE = 'Companies'
const PAGE_SIZE = 20
const DEBOUNCE_MS = 400
const MAX_SEARCH_LENGTH = 100
const DETAILS_PREVIEW_LENGTH = 80

const NO_COMPANIES_MESSAGE = 'Nothing here yet. Add the first company.'
const NO_MATCHES_MESSAGE = 'No companies match this search.'

function preview(text, limit) {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return '-'
  return clean.length > limit ? `${clean.slice(0, limit).trimEnd()}...` : clean
}

function ContactsCell({ contacts = [] }) {
  if (contacts.length === 0) return <span className="text-gray-600">None</span>
  return (
    <div className="w-40 whitespace-normal">
      <p className="text-gray-900">{contacts.length === 1 ? '1 contact' : `${contacts.length} contacts`}</p>
      <p className="text-sm break-words text-gray-600">{contacts[0].name}</p>
    </div>
  )
}

export default function CompaniesPage() {
  const [searchText, setSearchText] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [dialog, setDialog] = useState(null)
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(searchText.trim()), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [searchText])

  const filters = useMemo(() => ({ q: appliedSearch }), [appliedSearch])
  const filterKey = JSON.stringify(filters)

  // A new search starts again at page 1.
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listCompanies({ ...filters, page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => setResult({ key: requestKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [filters, page, requestKey])

  const loading = result.key !== requestKey

  function openDialog(next) {
    setSuccess('')
    setDialog(next)
  }

  const closeDialog = useCallback(() => setDialog(null), [])

  const handleSaved = useCallback((company, action) => {
    setDialog(null)
    setSuccess(action === 'created' ? `${company.name} was added.` : `${company.name} was saved.`)
    setReloadKey((key) => key + 1)
  }, [])

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (company) => (
        <p className="w-48 font-medium break-words whitespace-normal text-gray-900 md:w-56">{company.name}</p>
      ),
    },
    { key: 'contacts', header: 'Contacts', render: (company) => <ContactsCell contacts={company.contacts} /> },
    {
      key: 'details',
      header: 'Details',
      render: (company) => (
        <p className="w-64 break-words whitespace-normal text-gray-700 lg:w-80">
          {preview(company.details, DETAILS_PREVIEW_LENGTH)}
        </p>
      ),
    },
    {
      key: 'edit',
      header: <span className="sr-only">Actions</span>,
      render: (company) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => openDialog({ companyId: company._id })}
          aria-label={`Edit ${company.name}`}
        >
          Edit
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle="Companies have no login. Add them here, then choose them when you create a drive."
        actions={
          <Button onClick={() => openDialog({ companyId: null })} className="w-full md:w-auto">
            Add company
          </Button>
        }
      />

      <section aria-label="Search" className="mb-4 rounded-lg border border-gray-200 bg-white p-4">
        <Input
          label="Search by name"
          type="search"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          maxLength={MAX_SEARCH_LENGTH}
          placeholder="Start of the company name"
          autoComplete="off"
          className="md:max-w-md"
        />
      </section>

      {success && (
        <Alert tone="success" className="mb-4">
          {success}
        </Alert>
      )}

      {result.error && !loading ? (
        <Alert tone="error" title="Could not load companies">
          <p>{result.error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full md:w-auto"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </Alert>
      ) : (
        <div className="flex flex-col gap-4">
          <Table
            label="Companies"
            columns={columns}
            rows={result.items}
            rowKey="_id"
            loading={loading}
            emptyMessage={appliedSearch ? NO_MATCHES_MESSAGE : NO_COMPANIES_MESSAGE}
          />
          {!loading && result.meta && (
            <Pagination
              label="Companies pages"
              page={result.meta.page}
              limit={result.meta.limit}
              total={result.meta.total}
              onPageChange={(next) => setPageState({ filterKey, page: next })}
            />
          )}
        </div>
      )}

      {dialog && (
        <CompanyForm
          key={dialog.companyId ?? 'new'}
          companyId={dialog.companyId}
          onClose={closeDialog}
          onSaved={handleSaved}
        />
      )}
    </>
  )
}
