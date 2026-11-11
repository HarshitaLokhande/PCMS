import { useEffect, useId, useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { createCompany, getCompany, updateCompany } from '../../api/companies.js'
import { Alert, Button, Input, LoadingState, Modal, Textarea } from '../ui'

// Same limits as the server (routes/companySchemas.js, D79). The server stays the authority.
const NAME_MIN = 2
const NAME_MAX = 120
const DETAILS_MAX = 2000
const MAX_CONTACTS = 10
const CONTACT_NAME_MAX = 100
const EMAIL_MAX = 254
const PHONE_MAX = 20
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^[0-9 +\-()]{5,20}$/
const CONTACT_FIELDS = ['name', 'email', 'phone']

let nextRowKey = 0
const newRow = (contact = {}) => ({
  key: `contact-${(nextRowKey += 1)}`,
  name: contact.name ?? '',
  email: contact.email ?? '',
  phone: contact.phone ?? '',
})

const noErrors = () => ({ contacts: [] })
const hasErrors = (errors) => Boolean(errors.name || errors.details || errors.contacts.some(Boolean))

// The server collapses inner spaces in names, so compare and send the same form.
const normalizeName = (text) => text.trim().replace(/\s+/g, ' ')

function toContact(row) {
  const contact = { name: row.name.trim() }
  const email = row.email.trim().toLowerCase()
  const phone = row.phone.trim()
  if (email) contact.email = email
  if (phone) contact.phone = phone
  return contact
}

const contactsKey = (contacts = []) =>
  JSON.stringify(contacts.map(({ name, email, phone }) => [name ?? '', email ?? '', phone ?? '']))

function validate({ name, details, rows }) {
  const errors = noErrors()
  const cleanName = normalizeName(name)
  if (!cleanName) errors.name = 'Enter the company name.'
  else if (cleanName.length < NAME_MIN || cleanName.length > NAME_MAX) {
    errors.name = `Use ${NAME_MIN} to ${NAME_MAX} characters.`
  }
  if (details.trim().length > DETAILS_MAX) errors.details = `Use at most ${DETAILS_MAX} characters.`

  rows.forEach((row, index) => {
    const rowErrors = {}
    const contactName = row.name.trim()
    if (!contactName) rowErrors.name = 'Enter the contact name.'
    else if (contactName.length > CONTACT_NAME_MAX) rowErrors.name = `Use at most ${CONTACT_NAME_MAX} characters.`
    const email = row.email.trim()
    if (email && (email.length > EMAIL_MAX || !EMAIL_PATTERN.test(email))) {
      rowErrors.email = 'Enter a valid email address.'
    }
    const phone = row.phone.trim()
    if (phone && !PHONE_PATTERN.test(phone)) rowErrors.phone = 'Use 5 to 20 digits, spaces or + - ( ).'
    if (Object.keys(rowErrors).length > 0) errors.contacts[index] = rowErrors
  })
  return errors
}

// Server paths look like 'body.name' or 'body.contacts.2.email'. fieldErrors keeps only the last
// part, which would put a contact's name error on the company name, so the full path is read here.
function serverErrors(error) {
  const errors = noErrors()
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return errors
  for (const item of error.details) {
    if (!item || typeof item.path !== 'string' || !item.message) continue
    const parts = item.path.split('.').filter((part) => part !== 'body')
    const [field, index, contactField] = parts
    if ((field === 'name' || field === 'details') && parts.length === 1) {
      errors[field] ??= item.message
    } else if (field === 'contacts' && /^\d+$/.test(index ?? '') && CONTACT_FIELDS.includes(contactField)) {
      const position = Number(index)
      errors.contacts[position] = { [contactField]: item.message, ...errors.contacts[position] }
    }
  }
  return errors
}

function changedFields(company, payload) {
  const changes = {}
  if (payload.name !== company.name) changes.name = payload.name
  if (payload.details !== (company.details ?? '')) changes.details = payload.details
  if (contactsKey(payload.contacts) !== contactsKey(company.contacts)) changes.contacts = payload.contacts
  return changes
}

function ContactRow({ row, index, errors, disabled, onChange, onRemove }) {
  const number = index + 1
  return (
    <fieldset className="min-w-0 rounded-md border border-gray-200 p-3">
      <legend className="px-1 text-sm font-medium text-gray-800">Contact {number}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Name"
          required
          value={row.name}
          onChange={(event) => onChange('name', event.target.value)}
          maxLength={CONTACT_NAME_MAX}
          autoComplete="off"
          error={errors?.name}
          disabled={disabled}
          className="sm:col-span-2"
        />
        <Input
          label="Email"
          type="email"
          inputMode="email"
          value={row.email}
          onChange={(event) => onChange('email', event.target.value)}
          maxLength={EMAIL_MAX}
          autoComplete="off"
          error={errors?.email}
          disabled={disabled}
        />
        <Input
          label="Phone"
          type="tel"
          value={row.phone}
          onChange={(event) => onChange('phone', event.target.value)}
          maxLength={PHONE_MAX}
          autoComplete="off"
          error={errors?.phone}
          disabled={disabled}
        />
      </div>
      <Button
        variant="secondary"
        size="sm"
        className="mt-3 w-full sm:w-auto"
        onClick={onRemove}
        disabled={disabled}
        aria-label={`Remove contact ${number}`}
      >
        Remove
      </Button>
    </fieldset>
  )
}

function CompanyEditor({ company, onClose, onSaved }) {
  const formId = useId()
  const isEdit = Boolean(company)
  const [name, setName] = useState(company?.name ?? '')
  const [details, setDetails] = useState(company?.details ?? '')
  const [rows, setRows] = useState(() => (company?.contacts ?? []).map((contact) => newRow(contact)))
  const [errors, setErrors] = useState(noErrors)
  const [notice, setNotice] = useState(null)
  const [saving, setSaving] = useState(false)

  function changeRow(key, field, value) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, [field]: value } : row)))
  }

  function removeRow(index) {
    setRows((current) => current.filter((_, position) => position !== index))
    setErrors((current) => ({ ...current, contacts: current.contacts.filter((_, position) => position !== index) }))
  }

  function addRow() {
    setRows((current) => (current.length >= MAX_CONTACTS ? current : [...current, newRow()]))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setNotice(null)

    const found = validate({ name, details, rows })
    setErrors(found)
    if (hasErrors(found)) {
      setNotice({ tone: 'error', text: 'Fix the highlighted fields and try again.' })
      return
    }

    const payload = { name: normalizeName(name), details: details.trim(), contacts: rows.map(toContact) }
    let body
    if (isEdit) {
      body = changedFields(company, payload)
      if (Object.keys(body).length === 0) {
        setNotice({ tone: 'info', text: 'Nothing changed.' })
        return
      }
    } else {
      body = { name: payload.name }
      if (payload.details) body.details = payload.details
      if (payload.contacts.length > 0) body.contacts = payload.contacts
    }

    setSaving(true)
    try {
      const saved = isEdit ? await updateCompany(company._id, body) : await createCompany(body)
      onSaved(saved, isEdit ? 'updated' : 'created')
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrors({ ...noErrors(), name: error.message })
      } else {
        setErrors(serverErrors(error))
        setNotice({
          tone: 'error',
          title: isEdit ? 'Could not save the changes' : 'Could not add the company',
          text: errorMessage(error),
        })
      }
      setSaving(false)
    }
  }

  const close = () => {
    if (!saving) onClose()
  }

  return (
    <Modal
      open
      onClose={close}
      title={isEdit ? 'Edit company' : 'Add company'}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving} className="w-full sm:w-auto">
            {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Add company'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Company name"
          required
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            if (errors.name) setErrors((current) => ({ ...current, name: undefined }))
          }}
          maxLength={NAME_MAX}
          autoComplete="off"
          hint={`${NAME_MIN} to ${NAME_MAX} characters. Names must be unique.`}
          error={errors.name}
          disabled={saving}
        />
        <Textarea
          label="Details"
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          maxLength={DETAILS_MAX}
          hint={`${details.length} of ${DETAILS_MAX} characters`}
          error={errors.details}
          disabled={saving}
        />

        <fieldset className="min-w-0">
          <legend className="text-base font-semibold text-gray-900">Contacts</legend>
          <p className="mt-1 text-sm text-gray-600">
            {rows.length} of {MAX_CONTACTS} contacts. Email and phone are optional.
          </p>
          {rows.length > 0 && (
            <ul className="mt-3 flex flex-col gap-3">
              {rows.map((row, index) => (
                <li key={row.key}>
                  <ContactRow
                    row={row}
                    index={index}
                    errors={errors.contacts[index]}
                    disabled={saving}
                    onChange={(field, value) => changeRow(row.key, field, value)}
                    onRemove={() => removeRow(index)}
                  />
                </li>
              ))}
            </ul>
          )}
          <Button
            variant="secondary"
            className="mt-3 w-full sm:w-auto"
            onClick={addRow}
            disabled={saving || rows.length >= MAX_CONTACTS}
          >
            Add contact
          </Button>
        </fieldset>

        {notice && (
          <Alert tone={notice.tone} title={notice.title}>
            {notice.text}
          </Alert>
        )}
      </form>
    </Modal>
  )
}

// companyId empty means create. For edit the company is loaded fresh so changes are compared with what is stored.
export default function CompanyForm({ companyId, onClose, onSaved }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [load, setLoad] = useState({ key: -1, company: null, error: '' })

  useEffect(() => {
    if (!companyId) return undefined
    const controller = new AbortController()
    getCompany(companyId, { signal: controller.signal })
      .then((company) => setLoad({ key: reloadKey, company, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLoad({ key: reloadKey, company: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [companyId, reloadKey])

  if (!companyId) return <CompanyEditor company={null} onClose={onClose} onSaved={onSaved} />
  if (load.key === reloadKey && load.company) {
    return <CompanyEditor company={load.company} onClose={onClose} onSaved={onSaved} />
  }

  const loading = load.key !== reloadKey
  return (
    <Modal
      open
      onClose={onClose}
      title="Edit company"
      footer={
        <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
          Cancel
        </Button>
      }
    >
      {loading ? (
        <LoadingState text="Loading the company..." />
      ) : (
        <Alert tone="error" title="Could not load this company">
          <p>{load.error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full md:w-auto"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </Alert>
      )}
    </Modal>
  )
}
