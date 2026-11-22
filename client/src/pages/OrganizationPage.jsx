import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  createCategory,
  createDepartment,
  listCategories,
  listDepartments,
  updateCategory,
  updateDepartment,
} from '../api/org.js'
import NamedEntityPanel from '../components/org/NamedEntityPanel.jsx'
import ProgrammesPanel from '../components/org/ProgrammesPanel.jsx'
import SessionsPanel from '../components/org/SessionsPanel.jsx'
import { Button, PageHeader } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'

const TITLE = 'Organization'
const SUBTITLE =
  'Departments, categories, programmes and placement sessions. Deactivate instead of deleting.'

const TABS = [
  { id: 'departments', label: 'Departments' },
  { id: 'categories', label: 'Categories' },
  { id: 'programmes', label: 'Programmes' },
  { id: 'sessions', label: 'Sessions' },
]

const TAB_IDS = new Set(TABS.map((tab) => tab.id))

function tabFromSearch(searchParams) {
  const value = searchParams.get('tab')
  if (TAB_IDS.has(value)) return value
  return 'departments'
}

// ORG-1 to ORG-4 / D29, D37, D38, D41, D268, D269: admin writes structure; PO writes programmes only.
export default function OrganizationPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = tabFromSearch(searchParams)

  const setTab = useCallback(
    (next) => {
      const params = new URLSearchParams(searchParams)
      if (next === 'departments') params.delete('tab')
      else params.set('tab', next)
      setSearchParams(params, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  let panel
  if (tab === 'categories') {
    panel = (
      <NamedEntityPanel
        label="category"
        pluralLabel="Categories"
        canWrite={isAdmin}
        listFn={listCategories}
        createFn={createCategory}
        updateFn={updateCategory}
      />
    )
  } else if (tab === 'programmes') {
    panel = <ProgrammesPanel />
  } else if (tab === 'sessions') {
    panel = <SessionsPanel canWrite={isAdmin} />
  } else {
    panel = (
      <NamedEntityPanel
        label="department"
        pluralLabel="Departments"
        canWrite={isAdmin}
        listFn={listDepartments}
        createFn={createDepartment}
        updateFn={updateDepartment}
      />
    )
  }

  return (
    <>
      <PageHeader title={TITLE} subtitle={SUBTITLE} />

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Organization sections">
        {TABS.map((item) => {
          const active = tab === item.id
          return (
            <Button
              key={item.id}
              role="tab"
              aria-selected={active}
              variant={active ? 'primary' : 'secondary'}
              onClick={() => setTab(item.id)}
              className="min-h-10"
            >
              {item.label}
            </Button>
          )
        })}
      </div>

      <div role="tabpanel" aria-label={TABS.find((item) => item.id === tab)?.label || 'Organization'}>
        {panel}
      </div>
    </>
  )
}
