import { Link } from 'react-router-dom'
import { buttonClasses } from './buttonStyles.js'

export default function ButtonLink({
  to,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ref,
  ...props
}) {
  return (
    <Link
      {...props}
      ref={ref}
      to={to}
      className={buttonClasses({ variant, size, fullWidth, link: true, className })}
    >
      {children}
    </Link>
  )
}
