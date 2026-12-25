import { asientosIluminados } from '../utils/cotizadorTurismo'

function FilaAsientos({ ocupados, fila, capacidad }) {
  const inicio = fila * 4
  const puestos = [0, 1, 2, 3].map((offset) => {
    const n = inicio + offset + 1
    if (n > capacidad) return null
    const on = n <= ocupados
    return (
      <div
        key={n}
        aria-hidden="true"
        className={`h-5 w-5 rounded border text-[9px] font-semibold leading-5 text-center ${
          on
            ? 'border-[#1A6B3A] bg-[#16A34A] text-white'
            : 'border-[#E5E7EB] bg-slate-100 text-slate-400'
        }`}
      >
        {n}
      </div>
    )
  })
  return (
    <div className="flex items-center justify-center gap-1">
      {puestos[0]}
      {puestos[1]}
      <div className="w-3" />
      {puestos[2]}
      {puestos[3]}
    </div>
  )
}

export default function BusSeatMap({ totalPersonas, capacidadBus = 40 }) {
  const buses = asientosIluminados(totalPersonas, capacidadBus)
  const filas = Math.ceil(capacidadBus / 4)

  return (
    <div className="space-y-3" data-testid="bus-seat-map">
      <p className="text-xs text-slate-500">
        Esquema indicativo: los puestos se iluminan según la cantidad de personas. No se eligen asientos uno a uno.
      </p>
      <div className={`grid gap-3 ${buses.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {buses.map((bus) => (
          <div key={bus.bus} className="rounded-2xl border border-[#E5E7EB] bg-white p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#0F172A]">Bus {bus.bus}</p>
              <p className="text-xs text-slate-500">{bus.ocupados} / {bus.capacidad} puestos</p>
            </div>
            <div className="mx-auto max-w-[180px] rounded-[22px] border-2 border-[#1A6B3A] bg-[#F8FAFC] px-2 py-2">
              <div className="mb-2 flex items-center justify-between">
                <div className="rounded-md bg-[#1A6B3A] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                  Conductor
                </div>
                <div className="h-4 w-8 rounded-full border border-[#E5E7EB] bg-white" />
              </div>
              <div className="space-y-1">
                {Array.from({ length: filas }, (_, fila) => (
                  <FilaAsientos key={fila} fila={fila} ocupados={bus.ocupados} capacidad={bus.capacidad} />
                ))}
              </div>
              <p className="mt-2 text-center text-[9px] uppercase tracking-wide text-slate-400">Pasillo central</p>
            </div>
          </div>
        ))}
      </div>
      {Number(totalPersonas) > capacidadBus && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="buses-ocupados">
          Este grupo ocupa {buses.length} buses de {capacidadBus} puestos.
        </p>
      )}
    </div>
  )
}
