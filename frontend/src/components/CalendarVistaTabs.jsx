import { VISTAS_AGENDA } from './calendar/calendarioDia'

export default function CalendarVistaTabs({ vista, onChange }) {
  return (
    <div
      className="inline-flex w-full max-w-md rounded-xl bg-ink-100 p-1"
      role="tablist"
      aria-label="Vista del calendario"
      data-testid="calendario-tabs"
    >
      {VISTAS_AGENDA.map(([key, label]) => {
        const activa = vista === key
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activa}
            data-testid={`calendario-tab-${key}`}
            onClick={() => onChange(key)}
            className={`min-h-[40px] flex-1 rounded-lg px-3 text-sm font-bold transition-colors ${
              activa
                ? 'bg-[#1A6B3A] text-white shadow-sm'
                : 'text-ink-500 hover:text-ink-700'
            }`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
