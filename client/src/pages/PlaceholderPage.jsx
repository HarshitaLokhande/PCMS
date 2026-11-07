import { Card, EmptyState, PageHeader } from '../components/ui'

export default function PlaceholderPage({ route }) {
  return (
    <>
      <PageHeader title={route.title} />
      <Card>
        <EmptyState message={`This screen is built on ${route.builtOn}.`} />
      </Card>
    </>
  )
}
