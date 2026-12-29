import { AlertTriangle } from 'lucide-react'
import {
  esAlertaSinRecreador,
  etiquetaFaltantes,
  motivoAlerta,
  tieneFaltantesParciales,
} from '../utils/alertaRecreador'

export function BadgeSinRecreadorUrgente({ sol, user = null, className = '' }) {
  if (!esAlertaSinRecreador(sol, user)) return null
  const motivo = motivoAlerta(sol)
  return (
    <span
      data-testid="badge-sin-recreador-urgente"
      title={motivo ? `Sin recreador · Urgente. Motivo: ${motivo}` : 'Sin recreador · Urgente'}
      className={`inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#DC2626] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm ${className}`}
    >
      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
      Sin recreador · Urgente
    </span>
  )
}

export function BadgeFaltanRecreadores({ sol, className = '' }) {
  if (!tieneFaltantesParciales(sol)) return null
  const texto = etiquetaFaltantes(sol)
  return (
    <span
      data-testid="badge-faltan-recreadores"
      title={texto}
      className={`inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#B45309] ${className}`}
    >
      {texto}
    </span>
  )
}

export function AvisoAlertaDetalle({ sol, user = null }) {
  if (esAlertaSinRecreador(sol, user)) {
    const motivo = motivoAlerta(sol)
    return (
      <div
        data-testid="aviso-alerta-sin-recreador"
        className="rounded-md border-2 border-[#DC2626] bg-[#FEF2F2] px-3 py-2.5"
      >
        <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#B91C1C]">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          Sin recreador · Urgente
        </p>
        <p className="mt-1 text-sm font-medium text-[#7F1D1D]">
          El evento volvió a Por programar porque se desasignó el último recreador.
          {motivo ? ` Motivo: ${motivo}` : ''}
        </p>
      </div>
    )
  }
  if (tieneFaltantesParciales(sol)) {
    return (
      <div
        data-testid="aviso-faltan-recreadores"
        className="rounded-md border border-[#F59E0B] bg-[#FFFBEB] px-3 py-2"
      >
        <p className="text-xs font-bold text-[#B45309]">{etiquetaFaltantes(sol)}</p>
        <p className="mt-0.5 text-xs text-[#92400E]">
          El evento sigue programado, pero faltan recreadores respecto a los solicitados.
        </p>
      </div>
    )
  }
  return null
}
