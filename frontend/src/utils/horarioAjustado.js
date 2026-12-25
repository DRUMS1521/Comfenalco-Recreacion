import { calcHours } from './hours.js'
import { formatHora } from './timeFormat.js'

export function horarioEvento(sol) {
  return {
    inicio: sol?.hora_inicio || '',
    fin: sol?.hora_fin || '',
  }
}

/** Horario operativo del recreador. Si no hay ajuste, hereda el del evento. */
export function horarioRecreador(sol) {
  return {
    inicio: (sol?.hora_inicio_recreador || '').trim() || sol?.hora_inicio || '',
    fin: (sol?.hora_fin_recreador || '').trim() || sol?.hora_fin || '',
  }
}

export function jornadaRecreadorAjustada(sol) {
  if (!sol) return false
  const rec = horarioRecreador(sol)
  return Boolean(rec.inicio && rec.fin && (rec.inicio !== sol.hora_inicio || rec.fin !== sol.hora_fin))
}

export function formatDuracionHoras(horas) {
  if (!horas || horas <= 0) return '—'
  const texto = horas % 1 === 0 ? String(horas) : Number(horas).toFixed(1)
  return `${texto} h`
}

export function horasRecreador(sol) {
  const rec = horarioRecreador(sol)
  return calcHours(rec.inicio, rec.fin)
}

export function textoJornadaOperativa(sol) {
  if (!jornadaRecreadorAjustada(sol)) return ''
  const rec = horarioRecreador(sol)
  return `Evento: ${formatHora(sol.hora_inicio)}–${formatHora(sol.hora_fin)} · Recreador: ${formatHora(rec.inicio)}–${formatHora(rec.fin)} (${formatDuracionHoras(horasRecreador(sol))})`
}

export function sumarMinutos(hhmm, delta) {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  let total = h * 60 + m + delta
  total = Math.max(0, Math.min(23 * 60 + 55, total))
  const hh = String(Math.floor(total / 60)).padStart(2, '0')
  const mm = String(total % 60).padStart(2, '0')
  return `${hh}:${mm}`
}
