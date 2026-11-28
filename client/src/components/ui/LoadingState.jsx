import Spinner from './Spinner.jsx'

export default function LoadingState({ text = 'Loading...' }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center text-muted"
    >
      <Spinner size="lg" label={null} className="text-primary-700" />
      <p className="text-base">{text}</p>
    </div>
  )
}
