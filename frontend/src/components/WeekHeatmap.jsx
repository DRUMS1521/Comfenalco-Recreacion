import { formatHours, heatmapTone } from '../utils/hours'

const LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

/** Mini-grilla L–D con horas diarias e intensidad de carga. */
export default function WeekHeatmap({ days, selectedYmd, onSelectDay }) {
  return (
    <div className="week-heatmap" data-testid="week-heatmap" role="group" aria-label="Horas por día de la semana">
      {days.map((day, idx) => {
        const tone = heatmapTone(day.hours)
        const selected = selectedYmd === day.ymd
        const horasTxt = formatHours(day.hours)
        return (
          <button
            key={day.ymd}
            type="button"
            className={`week-heatmap-day week-heatmap-day--${tone}${selected ? ' is-selected' : ''}`}
            data-testid={`heatmap-day-${idx}`}
            data-tone={tone}
            data-hours={horasTxt}
            aria-pressed={selected}
            aria-label={`${LETRAS[idx]} ${horasTxt} h`}
            title={`${LETRAS[idx]} · ${horasTxt} h`}
            onClick={() => onSelectDay?.(day.ymd)}
          >
            <span className="week-heatmap-letter">{LETRAS[idx]}</span>
            <span className="week-heatmap-hours">{horasTxt}</span>
          </button>
        )
      })}
    </div>
  )
}
