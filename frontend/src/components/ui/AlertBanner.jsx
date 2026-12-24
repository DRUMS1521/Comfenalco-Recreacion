import StatusIcon from './StatusIcon'

const TONES = {
  error: {
    wrap: 'border-red-200 bg-red-50 text-red-900',
    title: 'text-red-900',
  },
  warning: {
    wrap: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
    title: 'text-[#B45309]',
  },
  info: {
    wrap: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    title: 'text-[#1D4ED8]',
  },
  success: {
    wrap: 'border-[#BBF7D0] bg-[#ECFDF5] text-[#166534]',
    title: 'text-[#166534]',
  },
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
      <span className="shrink-0 mt-0.5">
        <StatusIcon tone={tone} />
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
