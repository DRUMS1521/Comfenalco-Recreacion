const TONOS = {
  canceladas: {
    inactivo: 'bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] hover:bg-[#E2E8F0]',
    activo: 'bg-[#334155] text-white border border-[#334155] shadow-sm',
    punto: 'bg-[#475569]',
    puntoActivo: 'bg-white',
    conteoInactivo: 'bg-white text-[#334155] border border-[#CBD5E1]',
    conteoActivo: 'bg-white text-[#334155]',
  },
  por_programar: {
    inactivo: 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] hover:bg-[#FEF3C7]',
    activo: 'bg-[#D97706] text-white border border-[#D97706] shadow-sm',
    punto: 'bg-[#D97706]',
    puntoActivo: 'bg-white',
    conteoInactivo: 'bg-white text-[#B45309] border border-[#FDE68A]',
    conteoActivo: 'bg-white text-[#D97706]',
  },
  urgente: {
    inactivo: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEE2E2]',
    activo: 'bg-[#DC2626] text-white border border-[#DC2626] shadow-sm',
    punto: 'bg-[#DC2626]',
    puntoActivo: 'bg-white',
    conteoInactivo: 'bg-white text-[#B91C1C] border border-[#FECACA]',
    conteoActivo: 'bg-white text-[#DC2626]',
  },
  neutro: {
    inactivo: 'bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] hover:bg-[#E2E8F0]',
    activo: 'bg-[#0F172A] text-white border border-[#0F172A] shadow-sm',
    punto: 'bg-[#64748B]',
    puntoActivo: 'bg-white',
    conteoInactivo: 'bg-white text-[#334155] border border-[#CBD5E1]',
    conteoActivo: 'bg-white/20 text-white',
  },
}

export default function ChipFiltroSolicitudes({
  activo = false,
  onClick,
  label,
  count,
  tono = 'neutro',
  testId,
}) {
  const estilo = TONOS[tono] || TONOS.neutro
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={activo}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
        activo ? estilo.activo : estilo.inactivo
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${activo ? estilo.puntoActivo : estilo.punto}`} aria-hidden="true" />
      <span>{count !== undefined && count !== null ? `${label} (${count})` : label}</span>
      {count !== undefined && count !== null && (
        <span className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
          activo ? estilo.conteoActivo : estilo.conteoInactivo
        }`}
        >
          {count}
        </span>
      )}
    </button>
  )
}

export function claseAcentoEstado(estado) {
  if (estado === 'pendiente') {
    return 'border-l-4 border-l-[#D97706] bg-[#FFFBEB]/70'
  }
  if (estado === 'cancelado') {
    return 'border-l-4 border-l-[#475569] bg-[#F8FAFC]'
  }
  return ''
}
