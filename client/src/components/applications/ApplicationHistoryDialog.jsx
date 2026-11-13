import { Button, Modal } from '../ui'
import { formatDateTime } from '../../utils/dates.js'
import { ApplicationStatusBadge, EligibilityBadge } from './ApplicationBadges.jsx'

// D129: the status history of one application, oldest first, with the eligibility result stored at apply time.
export default function ApplicationHistoryDialog({ application, title, onClose }) {
  const history = application.statusHistory ?? []
  const eligibility = application.eligibilityResult ?? {}
  // D118: the stored reasons are message texts.
  const reasons = (Array.isArray(eligibility.reasons) ? eligibility.reasons : [])
    .map((reason) => (typeof reason === 'string' ? reason : reason?.message))
    .filter(Boolean)

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <section aria-label="Status history">
          <h3 className="mb-2 text-base font-semibold text-gray-900">Status history</h3>
          {history.length === 0 ? (
            <p className="text-gray-600">Nothing here yet.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {history.map((entry, index) => (
                <li key={`${entry.status}-${entry.at}-${index}`} className="rounded-md border border-gray-200 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <ApplicationStatusBadge status={entry.status} />
                    <span className="text-sm text-gray-600">{formatDateTime(entry.at)}</span>
                  </div>
                  {entry.note && <p className="mt-2 break-words whitespace-pre-line text-gray-800">{entry.note}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-label="Eligibility when you applied">
          <h3 className="mb-2 text-base font-semibold text-gray-900">Eligibility when you applied</h3>
          <EligibilityBadge status={eligibility.status} />
          {reasons.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-gray-800">
              {reasons.map((reason, index) => (
                <li key={`${index}-${reason}`} className="break-words">
                  {reason}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  )
}
