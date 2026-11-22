import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listPolicy } from '../api/policy.js'
import PolicyEditDialog from '../components/policy/PolicyEditDialog.jsx'
import PolicySettingRow from '../components/policy/PolicySettingRow.jsx'
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { groupPolicySettings } from '../utils/policyMeta.js'

const TITLE = 'Policy settings'
const SUBTITLE =
  'Settings are read from the database and take effect without restarting the server. Every change needs a reason and is recorded in the audit log.'
const EMPTY_MESSAGE = 'Nothing here yet'
const SAVED_MESSAGE = 'Saved. The new value is in effect now.'
const HISTORY_TO = '/audit?action=POLICY_UPDATED'

// ORG-5, ENG-10, AUD-1 / D30, D272: admin edits; PO reads. Fixed keys have no Edit.
export default function PolicyPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], error: '' })
  const [edit, setEdit] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const key = reloadKey
    listPolicy({ signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return
        setResult({ key, items, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key, items: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [reloadKey])

  const loading = result.key !== reloadKey

  function reload() {
    setReloadKey((key) => key + 1)
  }

  function handleSaved() {
    setEdit(null)
    setNotice(SAVED_MESSAGE)
    reload()
  }

  const groups = groupPolicySettings(result.items)

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading policy settings..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load policy settings">
        <p>{result.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 min-h-10 w-full md:w-auto" onClick={reload}>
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
        {groups.map((group) => (
          <Card key={group.name}>
            <h2 className="mb-1 text-lg font-semibold text-gray-900">{group.name}</h2>
            <ul className="min-w-0">
              {group.rows.map(({ setting, meta }) => (
                <PolicySettingRow
                  key={setting.key}
                  setting={setting}
                  meta={meta}
                  canEdit={isAdmin}
                  onEdit={(row, rowMeta) => {
                    setNotice('')
                    setEdit({ setting: row, meta: rowMeta })
                  }}
                />
              ))}
            </ul>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle={SUBTITLE}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
            {isAdmin && (
              <ButtonLink to={HISTORY_TO} variant="secondary" className="min-h-10 w-full sm:w-auto">
                History
              </ButtonLink>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setNotice('')
                reload()
              }}
              disabled={loading}
              className="min-h-10 w-full sm:w-auto"
            >
              Refresh
            </Button>
          </div>
        }
      />

      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}

      {body}

      {edit && (
        <PolicyEditDialog
          key={edit.setting.key}
          setting={edit.setting}
          meta={edit.meta}
          onClose={() => setEdit(null)}
          onSaved={handleSaved}
        />
      )}
    </>
  )
}
