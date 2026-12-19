import { ESTADOS, ESTADOS_FILTRO, opcionesPeriodo } from './constants'

export default function Filtros({
  rol, filtros, setFiltros, catalogos,
}) {
  const set = (k, v) => setFiltros((prev) => {
    const next = { ...prev, [k]: v }
    if (k === 'gestor_id') next.promotor_id = ''
    return next
  })

  const gestores = catalogos?.gestores || []
  let promotores = catalogos?.promotores || []
  if (rol === 'jefe' && filtros.gestor_id) {
    promotores = promotores.filter((p) => String(p.gestor_id) === String(filtros.gestor_id))
  }

  return (
    <div className="card-corp p-3 sm:p-4">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400 mr-1">Filtros</span>
        <select className="field-select py-2 text-xs w-auto" value={filtros.periodo} onChange={(e) => set('periodo', e.target.value)}>
          {opcionesPeriodo().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {rol === 'jefe' && (
          <select className="field-select py-2 text-xs w-auto" value={filtros.gestor_id} onChange={(e) => set('gestor_id', e.target.value)}>
            <option value="">Todos los gestores</option>
            {gestores.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
          </select>
        )}
        {rol !== 'promotor' && (
          <select className="field-select py-2 text-xs w-auto" value={filtros.promotor_id} onChange={(e) => set('promotor_id', e.target.value)}>
            <option value="">{rol === 'gestor' ? 'Todos mis promotores' : 'Todos los promotores'}</option>
            {promotores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        )}
        <input
          className="field-input py-2 text-xs w-40"
          placeholder="Empresa..."
          value={filtros.empresa}
          onChange={(e) => set('empresa', e.target.value)}
          list="empresas-comerciales"
        />
        <datalist id="empresas-comerciales">
          {(catalogos?.empresas || []).map((e) => <option key={e.id} value={e.nombre} />)}
        </datalist>
        <select className="field-select py-2 text-xs w-auto" value={filtros.tipo} onChange={(e) => set('tipo', e.target.value)}>
          <option value="">Todos los tipos</option>
          {(catalogos?.tipos || []).map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className="field-select py-2 text-xs w-auto" value={filtros.estado} onChange={(e) => set('estado', e.target.value)}>
          <option value="">Todos los estados</option>
          {ESTADOS_FILTRO.map((e) => <option key={e} value={e}>{ESTADOS[e].label}</option>)}
        </select>
      </div>
    </div>
  )
}

export function filtrosVacios() {
  return { periodo: 'mes', gestor_id: '', promotor_id: '', empresa: '', tipo: '', estado: '' }
}

export function paramsDeFiltros(filtros, rango) {
  const p = { fecha_desde: rango.desde, fecha_hasta: rango.hasta }
  if (filtros.gestor_id) p.gestor_id = filtros.gestor_id
  if (filtros.promotor_id) p.promotor_id = filtros.promotor_id
  if (filtros.empresa) p.empresa = filtros.empresa
  if (filtros.tipo) p.tipo = filtros.tipo
  if (filtros.estado) p.estado = filtros.estado
  return p
}
