import { agruparMananaTarde } from './calendarioSemantico'

export function SeparadorFranja({ titulo }) {
  return (
    <div className="cal-franja-sep" data-testid={`separador-${String(titulo).toLowerCase()}`}>
      <span>{titulo}</span>
    </div>
  )
}

export function ListaConFranjas({ eventos = [], renderEvento, className = 'space-y-1.5' }) {
  const { manana, tarde } = agruparMananaTarde(eventos)
  if (!manana.length && !tarde.length) return null
  return (
    <div className={className}>
      {manana.length > 0 && (
        <>
          <SeparadorFranja titulo="MAÑANA" />
          {manana.map((evento) => renderEvento(evento))}
        </>
      )}
      {tarde.length > 0 && (
        <>
          <SeparadorFranja titulo="TARDE" />
          {tarde.map((evento) => renderEvento(evento))}
        </>
      )}
    </div>
  )
}

export function PillSinRecreador() {
  return (
    <span className="cal-pill-sin-recreador" data-testid="pill-sin-recreador">
      Sin recreador
    </span>
  )
}
