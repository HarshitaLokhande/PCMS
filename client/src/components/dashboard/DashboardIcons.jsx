function IconShell({ children, label }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      {children}
    </svg>
  )
}

export function IconBriefcase() {
  return (
    <IconShell>
      <path d="M9 6V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1" />
      <rect x="3" y="6" width="18" height="14" rx="2" />
      <path d="M3 12h18" />
    </IconShell>
  )
}

export function IconApplications() {
  return (
    <IconShell>
      <path d="M8 6h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
      <path d="M5 16V5a2 2 0 0 1 2-2h9" />
      <path d="M10 11h6" />
      <path d="M10 15h4" />
    </IconShell>
  )
}

export function IconCalendar() {
  return (
    <IconShell>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
      <path d="M3 10h18" />
    </IconShell>
  )
}

export function IconBell() {
  return (
    <IconShell>
      <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </IconShell>
  )
}

export function IconQueue() {
  return (
    <IconShell>
      <path d="M8 7h13" />
      <path d="M8 12h13" />
      <path d="M8 17h13" />
      <path d="M3 7h.01" />
      <path d="M3 12h.01" />
      <path d="M3 17h.01" />
    </IconShell>
  )
}

export function IconTraining() {
  return (
    <IconShell>
      <path d="M3 10 12 5l9 5-9 5-9-5z" />
      <path d="M7 12.5v4.5c0 1 2.5 2.5 5 2.5s5-1.5 5-2.5v-4.5" />
      <path d="M21 10v6" />
    </IconShell>
  )
}

export function IconReviews() {
  return (
    <IconShell>
      <path d="M9 11l2 2 4-4" />
      <path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
    </IconShell>
  )
}

export function IconShortcut() {
  return (
    <IconShell>
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </IconShell>
  )
}
