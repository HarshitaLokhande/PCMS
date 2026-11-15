const base =
  'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

const variants = {
  primary: 'bg-blue-600 text-white shadow-xs enabled:hover:bg-blue-700',
  secondary: 'border border-gray-300 bg-white text-gray-800 shadow-xs enabled:hover:bg-gray-50',
  danger: 'bg-red-600 text-white shadow-xs enabled:hover:bg-red-700 focus-visible:outline-red-600',
  warning: 'bg-amber-500 text-white shadow-xs enabled:hover:bg-amber-600 focus-visible:outline-amber-600',
  ghost: 'bg-transparent text-blue-700 enabled:hover:bg-blue-50',
}

// Links have no :enabled state, so they get plain hover styles.
const linkHovers = {
  primary: 'hover:bg-blue-700',
  secondary: 'hover:bg-gray-50',
  danger: 'hover:bg-red-700',
  warning: 'hover:bg-amber-600',
  ghost: 'hover:bg-blue-50',
}

const sizes = {
  sm: 'min-h-10 px-3 text-sm',
  md: 'min-h-11 px-4 text-base',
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
