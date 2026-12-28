import { etiquetaTipoCliente } from '../utils/tipoCliente'

export default function TipoClienteBadge({ tipo, className = '' }) {
  const etiqueta = etiquetaTipoCliente(tipo)
  if (!etiqueta) return null
  const tono = tipo === 'afiliado'
    ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
    : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
  return (
    <span className={`inline-flex shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tono} ${className}`}>
      {etiqueta}
    </span>
  )
}
