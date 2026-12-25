import { dailyHoursTone, formatHours } from '../utils/hours'

const TONE_CLASS = {
  ok: 'daily-hours-badge daily-hours-badge--ok',
  long: 'daily-hours-badge daily-hours-badge--long',
  overload: 'daily-hours-badge daily-hours-badge--overload',
}

const TONE_LABEL = {
  ok: 'jornada regular',
  long: 'jornada larga',
  overload: 'sobrecarga diaria',
}

/** Encabezado visible de horas programadas de un recreador en un día. */
export default function DailyHoursBadge({ hours, eventCount }) {
  if (!eventCount) return null

  const tone = dailyHoursTone(hours)
  const horasTxt = formatHours(hours)
  const eventosTxt = eventCount === 1 ? '1 evento' : `${eventCount} eventos`

  return (
    <div
      className={`mb-1 rounded-md border px-1 py-1 text-center ${TONE_CLASS[tone]}`}
      data-testid="daily-hours-badge"
      data-tone={tone}
      data-hours={horasTxt}
      title={`${horasTxt} h · ${eventosTxt} · ${TONE_LABEL[tone]}`}
    >
      <p className="text-[13px] sm:text-sm font-extrabold leading-none tracking-tight">
        {horasTxt} h
      </p>
      <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide opacity-90">
        {eventosTxt}
      </p>
    </div>
  )
}
