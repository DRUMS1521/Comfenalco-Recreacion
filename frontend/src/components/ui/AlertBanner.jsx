const TONES = {
  error: {
    wrap: 'border-red-200 bg-red-50 text-red-900',
    icon: 'text-red-600',
    title: 'text-red-900',
  },
  warning: {
    wrap: 'border-accent-500/40 bg-[#fbf7ee] text-ink-800',
    icon: 'text-accent-700',
    title: 'text-ink-900',
  },
  info: {
    wrap: 'border-primary-200 bg-primary-50 text-primary-900',
    icon: 'text-primary-700',
    title: 'text-primary-900',
  },
  success: {
    wrap: 'border-primary-200 bg-primary-50 text-primary-900',
    icon: 'text-primary-700',
    title: 'text-primary-900',
  },
}

function Icon({ tone }) {
  if (tone === 'success') {
    return (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
      </svg>
    )
  }
  if (tone === 'info') {
    return (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    )
  }
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
    </svg>
  )
}

export default function AlertBanner({
  tone = 'warning',
  title,
  children,
  onRetry,
  retryLabel = 'Reintentar',
  className = '',
}) {
  const t = TONES[tone] || TONES.warning
  return (
    <div className={`rounded-md border px-3.5 py-3 flex items-start gap-3 ${t.wrap} ${className}`} role="alert">
      <span className={`shrink-0 mt-0.5 ${t.icon}`} aria-hidden="true">
        <Icon tone={tone} />
      </span>
      <div className="min-w-0 flex-1">
        {title && <p className={`text-sm font-semibold ${t.title}`}>{title}</p>}
        {children && <div className={`text-sm leading-relaxed ${title ? 'mt-0.5' : ''}`}>{children}</div>}
        {onRetry && (
          <button type="button" onClick={onRetry} className="btn-outline btn-sm mt-2.5">
            {retryLabel}
          </button>
        )}
      </div>
    </div>
  )
}
