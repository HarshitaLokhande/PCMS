import { isHttpUrl } from '../../utils/urls.js'

// D70: a stored link is clickable only when its protocol is http or https; anything else is plain text.
export default function ExternalLink({ href, children }) {
  const text = children ?? href
  if (!isHttpUrl(href)) return <span className="break-all">{text}</span>
  return (
    <a
      href={href.trim()}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-10 max-w-full items-center break-all text-accent-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
    >
      {text}
    </a>
  )
}
