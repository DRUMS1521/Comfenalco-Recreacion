import toast from 'react-hot-toast'
import { getErrorMessage } from './apiError'

const TONES = {
  success: { border: 'border-primary-500', icon: 'text-primary-300', label: 'Listo' },
  error: { border: 'border-red-500', icon: 'text-red-300', label: 'Error' },
  warning: { border: 'border-accent-500', icon: 'text-accent-400', label: 'Aviso' },
  info: { border: 'border-primary-400', icon: 'text-primary-300', label: 'Información' },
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

function textoSeguro(message) {
  if (typeof message === 'string' && message.trim()) return message.trim()
  if (message && typeof message === 'object') return getErrorMessage(message)
  return 'Ocurrió un aviso.'
}

function ToastCard({ t, message, tone }) {
  const cfg = TONES[tone] || TONES.info
  return (
    <div
      role="status"
      style={{ animation: t.visible ? 'toastIn .28s cubic-bezier(.22,1,.36,1)' : 'toastOut .2s ease forwards' }}
      className={`flex items-start gap-3 bg-ink-900 border-l-2 ${cfg.border} text-white px-3.5 py-3 rounded-md
        w-[min(100vw-1.5rem,22rem)] shadow-none`}
    >
      <span className={`${cfg.icon} shrink-0 mt-0.5`} aria-hidden="true">
        <Icon tone={tone} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider text-white/50 font-semibold">{cfg.label}</p>
        <p className="font-medium text-sm leading-snug break-words mt-0.5">{textoSeguro(message)}</p>
      </div>
      <button
        type="button"
        onClick={() => toast.dismiss(t.id)}
        className="text-white/50 hover:text-white transition-colors shrink-0 p-0.5"
        aria-label="Cerrar aviso"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}

function posicion() {
  if (typeof window !== 'undefined' && window.innerWidth < 640) return 'bottom-center'
  return 'top-right'
}

function mostrar(tone, message, duration) {
  toast.dismiss()
  toast.custom((t) => <ToastCard t={t} message={message} tone={tone} />, {
    id: 'comfenalco-toast',
    position: posicion(),
    duration,
  })
}

export const notify = {
  success(message) {
    mostrar('success', message, 3200)
  },
  error(message) {
    mostrar('error', message, 4800)
  },
  warning(message) {
    mostrar('warning', message, 4200)
  },
  info(message) {
    mostrar('info', message, 3600)
  },
  apiError(err, fallback) {
    mostrar('error', getErrorMessage(err, fallback), 4800)
  },
}
