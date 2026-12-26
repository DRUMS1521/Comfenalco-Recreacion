import {
  cabeceraDiariaVisible,
  dailyBarPct,
  dailyHoursTone,
  formatHours,
  textoExcesoDiario,
} from '../utils/hours'

const TONE_LABEL = {
  ok: 'jornada regular',
  long: 'jornada larga',
  overload: 'sobrecarga diaria',
}

/** Cabecera compacta: pill de horas, subtítulo y mini-barra de 3 px. */
export default function DailyHoursHeader({ hours, eventCount }) {
  if (!cabeceraDiariaVisible(eventCount)) return null

  const tone = dailyHoursTone(hours)
  const horasTxt = formatHours(hours)
  const caption = textoExcesoDiario(hours)
  const pct = dailyBarPct(hours)

  return (
    <div
      className="daily-hours-header mb-1"
      data-testid="daily-hours-header"
      data-tone={tone}
      data-hours={horasTxt}
      title={`${horasTxt} h · ${caption} · ${TONE_LABEL[tone]}`}
    >
      <div className="flex items-center justify-between gap-1 min-w-0">
        <span className={`daily-hours-pill daily-hours-pill--${tone}`}>
          {horasTxt} h
        </span>
        <span className="daily-hours-caption truncate">{caption}</span>
      </div>
      <div className="daily-hours-bar" aria-hidden="true">
        <div
          className={`daily-hours-bar-fill daily-hours-bar-fill--${tone}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
