import { useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Table,
} from '../components/ui'

const sampleColumns = [
  { key: 'company', header: 'Company' },
  { key: 'role', header: 'Role' },
  { key: 'location', header: 'Location' },
  { key: 'ctc', header: 'CTC (LPA)' },
  { key: 'deadline', header: 'Deadline (IST)' },
  { key: 'tag', header: 'Tag', render: (row) => <Badge tone={row.tagTone}>{row.tag}</Badge> },
]

const sampleRows = [
  { id: 'r1', company: 'Acme Software', role: 'Graduate Engineer Trainee', location: 'Pune', ctc: '6.5', deadline: '12 Nov 2026, 5:00 PM', tag: 'Sample green', tagTone: 'green' },
  { id: 'r2', company: 'Globex Analytics', role: 'Data Analyst', location: 'Bengaluru', ctc: '8.0', deadline: '15 Nov 2026, 11:59 PM', tag: 'Sample amber', tagTone: 'amber' },
  { id: 'r3', company: 'Initech Systems', role: 'Associate Consultant', location: 'Hyderabad', ctc: '7.2', deadline: '20 Nov 2026, 6:00 PM', tag: 'Sample blue', tagTone: 'blue' },
]

const programmeOptions = [
  { value: 'p1', label: 'Sample option one' },
  { value: 'p2', label: 'Sample option two' },
  { value: 'p3', label: 'Sample option three' },
]

function Row({ children }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>
}

export default function ComponentsPage() {
  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('not-an-email')
  const [password, setPassword] = useState('')
  const [programme, setProgramme] = useState('')

  return (
    <div className="min-h-dvh bg-gray-100">
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-6 lg:px-8">
        <PageHeader
          title="UI components"
          subtitle="Development showcase of every shared component and variant."
          actions={
            <>
              <Button variant="secondary">Secondary action</Button>
              <Button onClick={() => setModalOpen(true)}>Open modal</Button>
            </>
          }
        />

        <Card title="Buttons">
          <div className="space-y-4">
            <Row>
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="ghost">Ghost</Button>
            </Row>
            <Row>
              <Button size="sm">Primary sm</Button>
              <Button size="sm" variant="secondary">Secondary sm</Button>
              <Button size="sm" variant="danger">Danger sm</Button>
              <Button size="sm" variant="ghost">Ghost sm</Button>
            </Row>
            <Row>
              <Button loading>Saving</Button>
              <Button variant="secondary" loading>Loading</Button>
              <Button disabled>Disabled</Button>
              <Button variant="danger" disabled>Disabled danger</Button>
            </Row>
            <Row>
              <ButtonLink to="/dashboard">Link as primary</ButtonLink>
              <ButtonLink to="/dashboard" variant="secondary">Link as secondary</ButtonLink>
              <ButtonLink to="/dashboard" size="sm" variant="ghost">Link as ghost sm</ButtonLink>
            </Row>
            <Button fullWidth>Full width</Button>
          </div>
        </Card>

        <Card title="Form fields">
          <form className="grid grid-cols-1 gap-4 md:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
            <Input
              label="Full name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              hint="As printed on your marksheet."
            />
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              error="Enter a valid email address."
            />
            <Select
              label="Programme"
              placeholder="Choose a programme"
              options={programmeOptions}
              value={programme}
              onChange={(event) => setProgramme(event.target.value)}
            />
            <Select
              label="Programme (with error)"
              placeholder="Choose a programme"
              options={programmeOptions}
              defaultValue=""
              error="Select a programme."
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              hint="Use the eye button to show or hide what you typed."
            />
            <Input label="Disabled password" type="password" value="secret-value" disabled readOnly />
            <Input label="Disabled field" value="Read only value" disabled readOnly />
            <div className="flex items-end">
              <Button type="submit" fullWidth>Submit</Button>
            </div>
          </form>
        </Card>

        <Card title="Badges">
          <Row>
            <Badge tone="green">Green</Badge>
            <Badge tone="amber">Amber</Badge>
            <Badge tone="red">Red</Badge>
            <Badge tone="grey">Grey</Badge>
            <Badge tone="blue">Blue</Badge>
          </Row>
        </Card>

        <Card title="Alerts">
          <div className="space-y-3">
            <Alert tone="error" title="Something went wrong">The request could not be completed.</Alert>
            <Alert tone="warning" title="Heads up">Registration closes soon.</Alert>
            <Alert tone="info">This is an informational message without a title.</Alert>
            <Alert tone="success" title="Saved">Your changes were saved.</Alert>
          </div>
        </Card>

        <Card title="Loading and empty states" actions={<Badge tone="blue">Card actions slot</Badge>}>
          <div className="space-y-4">
            <Row>
              <Spinner size="sm" />
              <Spinner className="text-blue-600" />
              <Spinner size="lg" className="text-gray-500" />
            </Row>
            <div className="rounded-md border border-dashed border-gray-300">
              <LoadingState text="Loading drives..." />
            </div>
            <div className="rounded-md border border-dashed border-gray-300">
              <EmptyState
                message="When something is added it will show up here."
                action={<Button size="sm" variant="secondary">Add something</Button>}
              />
            </div>
          </div>
        </Card>

        <Card title="Table with rows">
          <Table label="Sample drives" columns={sampleColumns} rows={sampleRows} rowKey="id" />
        </Card>

        <Card title="Empty table">
          <Table columns={sampleColumns} rows={[]} rowKey="id" />
        </Card>

        <Card title="Loading table">
          <Table columns={sampleColumns} rows={sampleRows} rowKey="id" loading />
        </Card>

        <Card title="Modal">
          <Button onClick={() => setModalOpen(true)}>Open modal</Button>
        </Card>
      </main>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Confirm action"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={() => setModalOpen(false)}>Confirm</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p>Press Escape, click the backdrop or use the buttons to close this dialog.</p>
          <Input label="Reason" placeholder="Optional reason" />
          {Array.from({ length: 12 }, (_, index) => (
            <p key={index} className="text-gray-600">
              Filler paragraph {index + 1} so the dialog body scrolls inside on short screens.
            </p>
          ))}
        </div>
      </Modal>
    </div>
  )
}
