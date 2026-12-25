import { formatHora } from './timeFormat'

/** True si Recreación ya guardó el horario pedido originalmente y difiere del vigente. */
export function horarioFueAjustado(sol) {
  if (!sol?.hora_inicio_original || !sol?.hora_fin_original) return false
  return sol.hora_inicio_original !== sol.hora_inicio || sol.hora_fin_original !== sol.hora_fin
}

export function textoHorarioOriginal(sol) {
  if (!horarioFueAjustado(sol)) return ''
  return `Original: ${formatHora(sol.hora_inicio_original)} – ${formatHora(sol.hora_fin_original)}`
}

export function etiquetaHorarioAjustado(sol) {
  const original = textoHorarioOriginal(sol)
  return original ? `Horario ajustado · ${original}` : ''
}

export function formatDuracionHoras(horas) {
  if (!horas || horas <= 0) return '—'
  const texto = horas % 1 === 0 ? String(horas) : Number(horas).toFixed(1)
  return `${texto} h`
}
