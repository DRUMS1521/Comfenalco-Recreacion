import { useEffect } from 'react'
import toast from 'react-hot-toast'
import { getErrorMessage } from './apiError'
import StatusIcon, { ConfettiBurst } from '../components/ui/StatusIcon'

const TONES = {
  success: { label: 'Listo', island: 'island-success' },
  error: { label: 'Error', island: 'island-error' },
  warning: { label: 'Aviso', island: 'island-warning' },
  info: { label: 'Información', island: 'island-info' },
}

function textoSeguro(message) {
  if (typeof message === 'string' && message.trim()) return message.trim()
  if (message && typeof message === 'object') return getErrorMessage(message)
  return 'Ocurrió un aviso.'
}

function vibrarError() {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([40, 30, 40])
  } catch {
    /* algunos navegadores bloquean vibrate fuera de un gesto */
  }
}

function ToastCard({ t, message, tone }) {
  const cfg = TONES[tone] || TONES.info

  useEffect(() => {
    if (tone === 'error' && t.visible) vibrarError()
  }, [tone, t.visible, t.id])

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid={`toast-${tone}`}
      className={`island-toast ${cfg.island} ${t.visible ? 'island-in' : 'island-out'} pointer-events-auto`}
    >
      <span className="relative shrink-0">
        <StatusIcon tone={tone} size="lg" />
        {tone === 'success' && t.visible ? <ConfettiBurst /> : null}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider text-white/55 font-semibold">{cfg.label}</p>
        <p className="font-medium text-sm leading-snug break-words mt-0.5 text-white">{textoSeguro(message)}</p>
      </div>
      <button
        type="button"
        onClick={() => toast.dismiss(t.id)}
        className="island-close text-white/55 hover:text-white transition-colors shrink-0"
        aria-label="Cerrar notificación"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}

function mostrar(tone, message, duration) {
  toast.dismiss()
  toast.custom((t) => <ToastCard t={t} message={message} tone={tone} />, {
    id: 'comfenalco-toast',
    position: 'top-center',
    duration,
  })
}

export const notify = {
  success(message) {
    mostrar('success', message, 3500)
  },
  error(message) {
    mostrar('error', message, 4500)
  },
  warning(message) {
    mostrar('warning', message, 4200)
  },
  info(message) {
    mostrar('info', message, 3600)
  },
  apiError(err, fallback) {
    mostrar('error', getErrorMessage(err, fallback), 4500)
  },
}
