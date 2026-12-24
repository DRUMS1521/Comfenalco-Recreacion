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
      <div className="grid grid-cols-1 sm:flex sm:items-center sm:gap-2 sm:flex-wrap gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400 sm:mr-1">Filtros</span>
        <label className="min-w-0 sm:w-auto">
          <span className="sr-only">Periodo</span>
          <select aria-label="Periodo" className="field-select py-2 text-xs w-full sm:w-auto" value={filtros.periodo} onChange={(e) => set('periodo', e.target.value)}>
            {opcionesPeriodo().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {rol === 'jefe' && (
          <label className="min-w-0 sm:w-auto">
            <span className="sr-only">Gestor</span>
            <select aria-label="Gestor" className="field-select py-2 text-xs w-full sm:w-auto" value={filtros.gestor_id} onChange={(e) => set('gestor_id', e.target.value)}>
              <option value="">Todos los gestores</option>
              {gestores.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
            </select>
          </label>
        )}
        {rol !== 'promotor' && (
          <label className="min-w-0 sm:w-auto">
            <span className="sr-only">Promotor</span>
            <select aria-label="Promotor" className="field-select py-2 text-xs w-full sm:w-auto" value={filtros.promotor_id} onChange={(e) => set('promotor_id', e.target.value)}>
              <option value="">{rol === 'gestor' ? 'Todos mis promotores' : 'Todos los promotores'}</option>
              {promotores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </label>
        )}
        <label className="min-w-0 sm:w-40">
          <span className="sr-only">Empresa</span>
          <input
            aria-label="Empresa"
            className="field-input py-2 text-xs w-full sm:w-40"
            placeholder="Empresa..."
            value={filtros.empresa}
            onChange={(e) => set('empresa', e.target.value)}
            list="empresas-comerciales"
          />
        </label>
        <datalist id="empresas-comerciales">
          {(catalogos?.empresas || []).map((e) => <option key={e.id} value={e.nombre} />)}
        </datalist>
        <label className="min-w-0 sm:w-auto">
          <span className="sr-only">Tipo</span>
          <select aria-label="Tipo" className="field-select py-2 text-xs w-full sm:w-auto" value={filtros.tipo} onChange={(e) => set('tipo', e.target.value)}>
            <option value="">Todos los tipos</option>
            {(catalogos?.tipos || []).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="min-w-0 sm:w-auto">
          <span className="sr-only">Estado</span>
          <select aria-label="Estado" className="field-select py-2 text-xs w-full sm:w-auto" value={filtros.estado} onChange={(e) => set('estado', e.target.value)}>
            <option value="">Todos los estados</option>
            {ESTADOS_FILTRO.map((e) => <option key={e} value={e}>{ESTADOS[e].label}</option>)}
          </select>
        </label>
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
