import { Card, PageHeader } from '../ui'

export default function CenteredLayout({ title, subtitle, footer, children }) {
  return (
    <main className="auth-blobs flex min-h-dvh items-center justify-center bg-sand px-4 py-8">
      <span className="auth-blob-coral" aria-hidden="true" />
      <div className="fade-up w-full max-w-md min-w-0">
        <PageHeader title={title} subtitle={subtitle} centered />
        <Card>{children}</Card>
        {footer}
      </div>
    </main>
  )
}
