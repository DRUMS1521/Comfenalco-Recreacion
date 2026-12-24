const CHECK_LEN = 24
const X_LEN = 18

export default function StatusIcon({ tone = 'info', size = 'md', animated = true }) {
  const dim = size === 'lg' ? 'w-9 h-9' : 'w-7 h-7'
  const svg = size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'
  const motion = animated ? 'status-icon-motion' : ''

  if (tone === 'success') {
    return (
      <span
        className={`status-icon status-icon-success ${dim} ${motion} inline-flex items-center justify-center rounded-full bg-[#1A6B3A] text-white shadow-[0_0_0_3px_rgba(22,163,74,0.22)]`}
        aria-hidden="true"
      >
        <svg className={svg} viewBox="0 0 24 24" fill="none">
          <path
            className={animated ? 'status-check-draw' : ''}
            d="M5 13l4 4L19 7"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={animated ? { strokeDasharray: CHECK_LEN, strokeDashoffset: CHECK_LEN } : undefined}
          />
        </svg>
      </span>
    )
  }

  if (tone === 'error') {
    return (
      <span
        className={`status-icon status-icon-error ${dim} ${motion} inline-flex items-center justify-center rounded-full bg-[#DC2626] text-white shadow-[0_0_0_3px_rgba(220,38,38,0.22)]`}
        aria-hidden="true"
      >
        <svg className={svg} viewBox="0 0 24 24" fill="none">
          <path
            className={animated ? 'status-x-draw' : ''}
            d="M7 7l10 10M17 7L7 17"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            style={animated ? { strokeDasharray: X_LEN, strokeDashoffset: X_LEN } : undefined}
          />
        </svg>
      </span>
    )
  }

  if (tone === 'info') {
    return (
      <span
        className={`status-icon ${dim} inline-flex items-center justify-center rounded-full bg-[#1D4ED8] text-white`}
        aria-hidden="true"
      >
        <svg className={svg} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M12 16v-4m0-4h.01" />
        </svg>
      </span>
    )
  }

  return (
    <span
      className={`status-icon ${dim} inline-flex items-center justify-center rounded-full bg-[#D97706] text-white`}
      aria-hidden="true"
    >
      <svg className={svg} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M12 9v3m0 3h.01" />
      </svg>
    </span>
  )
}

export function ConfettiBurst() {
  return (
    <span className="island-confetti" aria-hidden="true">
      <i className="c1" />
      <i className="c2" />
      <i className="c3" />
      <i className="c4" />
      <i className="c5" />
      <i className="c6" />
      <i className="c7" />
      <i className="c8" />
    </span>
  )
}
