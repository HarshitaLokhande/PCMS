import { Card, PageHeader } from '../ui'

export default function CenteredLayout({ title, subtitle, footer, children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      <div className="w-full max-w-md min-w-0">
        <PageHeader title={title} subtitle={subtitle} centered />
        <Card>{children}</Card>
        {footer}
      </div>
    </main>
  )
}
