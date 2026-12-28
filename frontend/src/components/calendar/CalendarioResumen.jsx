import {
  LEYENDA_SEMANTICA_CALENDARIO,
  resumenPeriodoCalendario,
  textoResumenPeriodo,
} from './calendarioSemantico'

export default function CalendarioResumen({ eventos = [] }) {
  const resumen = resumenPeriodoCalendario(eventos)
  return (
    <div className="cal-resumen" data-testid="calendario-resumen">
      <p className="cal-resumen-pulso" data-testid="calendario-resumen-pulso">
        {textoResumenPeriodo(resumen)}
      </p>
      <div className="cal-leyenda" data-testid="calendario-leyenda">
        {LEYENDA_SEMANTICA_CALENDARIO.map((item) => (
          <span key={item.key} className="cal-leyenda-item">
            <i className="cal-leyenda-punto" style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  )
}
