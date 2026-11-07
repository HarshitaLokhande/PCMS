import { Link } from 'react-router-dom'
import { Card, PageHeader } from '../ui'

export default function AuthLayout({ title, subtitle, footerText, footerLinkTo, footerLinkLabel, children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      <div className="w-full max-w-md min-w-0">
        <PageHeader title={title} subtitle={subtitle} centered />
        <Card>{children}</Card>
        {footerLinkTo && (
          <p className="mt-4 flex flex-wrap items-center justify-center gap-x-1 text-center text-base text-gray-700">
            {footerText}
            <Link
              to={footerLinkTo}
              className="inline-flex min-h-10 items-center rounded-md px-1 font-medium text-blue-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {footerLinkLabel}
            </Link>
          </p>
        )}
      </div>
    </main>
  )
}
