import Spinner from './Spinner.jsx'

const base =
  'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

const variants = {
  primary: 'bg-blue-600 text-white shadow-xs enabled:hover:bg-blue-700',
  secondary: 'border border-gray-300 bg-white text-gray-800 shadow-xs enabled:hover:bg-gray-50',
  danger: 'bg-red-600 text-white shadow-xs enabled:hover:bg-red-700 focus-visible:outline-red-600',
  ghost: 'bg-transparent text-blue-700 enabled:hover:bg-blue-50',
}

const sizes = {
  sm: 'min-h-10 px-3 text-sm',
  md: 'min-h-11 px-4 text-base',
}

export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  type = 'button',
  disabled = false,
  className = '',
  children,
  ref,
  ...props
}) {
  const classes = [
    base,
    variants[variant] ?? variants.primary,
    sizes[size] ?? sizes.md,
    fullWidth ? 'w-full' : '',
    className,
  ].join(' ')

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
    >
      {loading && <Spinner size="sm" label={null} />}
      {children}
    </button>
  )
}
