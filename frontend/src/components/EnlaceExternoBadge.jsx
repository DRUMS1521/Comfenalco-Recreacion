import { etiquetaEnlaceExterno } from '../utils/enlacePublico'

export default function EnlaceExternoBadge({ solicitud, className = '' }) {
  const etiqueta = etiquetaEnlaceExterno(solicitud)
  if (!etiqueta) return null
  return (
    <span
      className={`inline-flex max-w-full rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1D4ED8] ${className}`}
      data-testid="badge-enlace-externo"
      title={etiqueta}
    >
      {etiqueta}
    </span>
  )
}
