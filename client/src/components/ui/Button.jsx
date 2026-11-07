import Spinner from './Spinner.jsx'
import { buttonClasses } from './buttonStyles.js'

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
  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, fullWidth, className })}
    >
      {loading && <Spinner size="sm" label={null} />}
      {children}
    </button>
  )
}
