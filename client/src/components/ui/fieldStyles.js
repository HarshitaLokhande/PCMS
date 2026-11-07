const fieldBase =
  'block min-h-11 w-full rounded-md border bg-white px-3 py-2 text-base text-gray-900 shadow-xs ' +
  'placeholder:text-gray-400 focus:outline-2 focus:outline-offset-0 ' +
  'disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500'

export const labelClasses = 'mb-1 block text-sm font-medium text-gray-800'

export function fieldClasses(hasError) {
  return `${fieldBase} ${
    hasError
      ? 'border-red-500 focus:border-red-600 focus:outline-red-600'
      : 'border-gray-300 focus:border-blue-600 focus:outline-blue-600'
  }`
}
