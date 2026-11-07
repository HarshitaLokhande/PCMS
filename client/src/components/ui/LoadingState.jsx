import Spinner from './Spinner.jsx'

export default function LoadingState({ text = 'Loading...' }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center text-gray-600"
    >
      <Spinner size="lg" label={null} className="text-blue-600" />
      <p className="text-base">{text}</p>
    </div>
  )
}
