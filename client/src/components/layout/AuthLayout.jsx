import { Link } from 'react-router-dom'
import CenteredLayout from './CenteredLayout.jsx'

export default function AuthLayout({ title, subtitle, footerText, footerLinkTo, footerLinkLabel, children }) {
  const footer = footerLinkTo && (
    <p className="mt-4 flex flex-wrap items-center justify-center gap-x-1 text-center text-base text-gray-700">
      {footerText}
      <Link
        to={footerLinkTo}
        className="inline-flex min-h-10 items-center rounded-md px-1 font-medium text-blue-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {footerLinkLabel}
      </Link>
    </p>
  )

  return (
    <CenteredLayout title={title} subtitle={subtitle} footer={footer}>
      {children}
    </CenteredLayout>
  )
}
