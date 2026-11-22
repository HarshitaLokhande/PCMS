import { Badge, Button } from '../ui'
import { formatPolicyValue } from '../../utils/policyMeta.js'

export default function PolicySettingRow({ setting, meta, canEdit, onEdit }) {
  const label = meta?.label ?? setting.key
  const help = meta?.help
  const fixed = Boolean(meta?.fixed)
  const display = formatPolicyValue(meta, setting.value)
  const showEdit = canEdit && meta && !fixed

  return (
    <li className="min-w-0 border-t border-gray-100 py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-medium break-words text-gray-900">{label}</p>
            {fixed && (
              <Badge tone="grey" wrap>
                Fixed in version 1
              </Badge>
            )}
          </div>
          {help && <p className="mt-1 text-sm break-words text-gray-600">{help}</p>}
          {!meta && (
            <p className="mt-1 text-sm break-words text-gray-600">
              This setting is not in the current map. Shown as returned by the server.
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:items-end sm:shrink-0">
          <p className="text-base break-words text-gray-900 sm:text-right">{display}</p>
          {showEdit && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onEdit(setting, meta)}
              className="min-h-10 w-full sm:w-auto"
            >
              Edit
            </Button>
          )}
        </div>
      </div>
    </li>
  )
}
