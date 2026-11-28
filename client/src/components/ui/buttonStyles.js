const base =
  'btn-motion inline-flex items-center justify-center gap-2 rounded-md font-medium ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

const variants = {
  primary: 'bg-accent-600 text-white shadow-card enabled:hover:bg-accent-700',
  accent: 'bg-accent-600 text-white shadow-card enabled:hover:bg-accent-700',
  secondary: 'border border-primary-300 bg-surface text-ink shadow-card enabled:hover:bg-primary-50',
  danger: 'bg-danger text-white shadow-card enabled:hover:bg-danger-hover focus-visible:outline-danger',
  warning: 'bg-warning text-white shadow-card enabled:hover:bg-warning/90 focus-visible:outline-warning',
  ghost: 'bg-transparent text-primary-700 enabled:hover:bg-primary-50',
}

// Links have no :enabled state, so they get plain hover styles.
const linkHovers = {
  primary: 'hover:bg-accent-700',
  accent: 'hover:bg-accent-700',
  secondary: 'hover:bg-primary-50',
  danger: 'hover:bg-danger-hover',
  warning: 'hover:bg-warning/90',
  ghost: 'hover:bg-primary-50',
}

const sizes = {
  sm: 'min-h-10 px-3 type-label',
  md: 'min-h-11 px-4 type-body font-medium',
}

export function buttonClasses({ variant = 'primary', size = 'md', fullWidth = false, link = false, className = '' }) {
  const known = variants[variant] ? variant : 'primary'
  return [
    base,
    variants[known],
    link ? linkHovers[known] : '',
    sizes[size] ?? sizes.md,
    fullWidth ? 'w-full' : '',
    className,
  ].join(' ')
}
