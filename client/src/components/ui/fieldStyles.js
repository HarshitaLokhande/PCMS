const fieldBase =
  'block min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-base text-ink shadow-card ' +
  'placeholder:text-primary-400 focus:outline-2 focus:outline-offset-2 ' +
  'disabled:cursor-not-allowed disabled:bg-primary-50 disabled:text-muted'

export const labelClasses = 'mb-1 block text-sm font-medium text-ink'

export function fieldClasses(hasError) {
  return `${fieldBase} ${
    hasError
      ? 'border-danger focus:border-danger focus:outline-danger'
      : 'border-sand-border focus:border-primary-600 focus:outline-primary-600'
  }`
}
