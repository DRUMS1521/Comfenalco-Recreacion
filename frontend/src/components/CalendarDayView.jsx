import { formatHora } from '../utils/timeFormat'
import { horarioRecreador, textoJornadaOperativa } from '../utils/horarioAjustado'
import { nombreEmpresaSinNit } from '../utils/empresa'
import {
  DIAS_CORTOS,
  addDays,
  agruparFranjas,
  coberturaRecreadores,
  estadoVisualEvento,
  etiquetaDiaLarga,
  fechasConEventos,
  formatDuracion,
  formatHorasTotales,
  horasProgramadas,
  inicialesNombre,
  parseYMD,
  ahoraBogota,
  proximoDiaConEventos,
  semanaDe,
  ymdBogota,
  ymdLocal,
} from './calendar/calendarioDia'
import { ETIQUETA_CALENDARIO, acentoCalendario, estiloCalendario, origenCalendario, TEXTO_SECUNDARIO_CALENDARIO } from '../comercial/constants'

function BandaRecreadores({ evento, puedeAsignar, onAsignar, onVerDetalle, origen }) {
  const cobertura = coberturaRecreadores(evento)
  const incompleta = !cobertura.completa
  const cajaClara = Boolean(origen)
  const tono = cajaClara
    ? 'cal-caja-clara border-white'
    : incompleta
      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
      : 'bg-[#ECFDF5] border-[#BBF7D0] text-[#14532D]'
  const avatar = cajaClara ? acentoCalendario(origen) : '#1A6B3A'

  return (
    <div
      data-testid="banda-recreador"
      className={`mt-2.5 rounded-lg border px-2.5 py-2 ${tono}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`text-[10px] font-bold uppercase tracking-wider ${cajaClara ? 'text-[#0F172A]' : ''}`}>
          {cobertura.etiqueta}
        </p>
        {incompleta && puedeAsignar && onAsignar && (
          <button
            type="button"
            data-testid="btn-asignar-recreador"
            onClick={(e) => {
              e.stopPropagation()
              onAsignar(evento)
            }}
            className="shrink-0 rounded-md bg-[#B91C1C] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#991B1B]"
          >
            Asignar
          </button>
        )}
        {incompleta && !puedeAsignar && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onVerDetalle?.(evento)
            }}
            className="shrink-0 text-[11px] font-bold underline-offset-2 hover:underline"
          >
            Ver
          </button>
        )}
      </div>
      {cobertura.recreadores.length > 0 ? (
        <ul className="mt-1.5 space-y-1.5">
          {cobertura.recreadores.map((rec) => (
            <li key={rec.id || rec.nombre} className="flex items-center gap-2 min-w-0">
              <span
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{ backgroundColor: avatar }}
              >
                {inicialesNombre(rec.nombre)}
              </span>
              <span className="min-w-0 text-sm font-bold leading-tight text-[#0F172A] break-words">
                {rec.nombre}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm font-bold leading-snug">Sin recreadores asignados</p>
      )}
    </div>
  )
}

function NodoEstado({ estado }) {
  if (estado === 'en_curso') {
    return <span className="relative z-10 h-3 w-3 rounded-full bg-white ring-2 ring-white" />
  }
  if (estado === 'finalizada') {
    return <span className="relative z-10 h-3 w-3 rounded-full bg-[#16A34A] ring-2 ring-[var(--cf-bg)]" />
  }
  if (estado === 'sin_recreadores') {
    return <span className="relative z-10 h-3 w-3 rounded-full border-2 border-[#E11D48] bg-white ring-2 ring-[var(--cf-bg)]" />
  }
  return <span className="relative z-10 h-3 w-3 rounded-full border-2 border-[#16A34A] bg-white ring-2 ring-[var(--cf-bg)]" />
}

function TarjetaTimeline({
  evento,
  ahora,
  puedeAsignar,
  onAsignar,
  onVerDetalle,
  onFinalizar,
  mostrarJornadaRecreador = false,
}) {
  const estado = estadoVisualEvento(evento, ahora)
  const enCurso = estado === 'en_curso'
  const sinRec = estado === 'sin_recreadores'
  const jornada = mostrarJornadaRecreador
    ? horarioRecreador(evento)
    : { inicio: evento.hora_inicio, fin: evento.hora_fin }
  const duracion = formatDuracion(jornada.inicio, jornada.fin)
  const horaCorta = formatHora(jornada.inicio)
  const [hora, ampm] = horaCorta.split(' ')

  const puedeFinalizarse = Boolean(
    onFinalizar
    && evento.estado === 'programado'
    && evento.hora_fin
    && new Date() > new Date(`${String(evento.fecha_evento).slice(0, 10)}T${evento.hora_fin}:00`),
  )

  const origen = origenCalendario(evento)
  const estiloOrigen = estiloCalendario(evento)
  const cardCls = estiloOrigen
    ? ''
    : enCurso
      ? 'bg-[#1A6B3A] border-[#14532D] text-white shadow-md'
      : sinRec
        ? 'bg-[#FEF2F2] border-[#FECACA]'
        : 'bg-white border-[#E2E8F0]'

  return (
    <div className="grid grid-cols-[52px_16px_minmax(0,1fr)] gap-x-2 sm:grid-cols-[64px_18px_minmax(0,1fr)]">
      <div className="pt-3 text-right">
        <p className={`text-xs font-bold leading-none ${enCurso ? 'text-[#1A6B3A]' : 'text-[#0F172A]'}`}>{hora}</p>
        <p className="mt-0.5 text-[10px] font-semibold uppercase text-ink-400">{ampm}</p>
        {duracion && <p className="mt-1 text-[10px] font-semibold text-ink-400">{duracion}</p>}
      </div>
      <div className="relative flex justify-center">
        <span className="absolute inset-y-0 w-px bg-[#D1D5DB]" aria-hidden="true" />
        <span className="relative mt-4">
          <NodoEstado estado={estado} />
        </span>
      </div>
      <article
        data-testid="tarjeta-evento-dia"
        data-origen={origen || 'normal'}
        className={`mb-3 min-w-0 rounded-xl border p-3 ${cardCls}`}
        style={estiloOrigen || undefined}
      >
        <button
          type="button"
          onClick={() => onVerDetalle?.(evento)}
          className="w-full min-w-0 text-left"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className={`text-sm font-bold leading-snug break-words ${estiloOrigen ? 'text-white' : enCurso ? 'text-white' : 'text-[#0F172A]'}`}>
                  {nombreEmpresaSinNit(evento.empresa)}
                </h4>
                {origen && ETIQUETA_CALENDARIO[origen] && (
                  <span className="cal-badge-origen rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide">
                    {ETIQUETA_CALENDARIO[origen]}
                  </span>
                )}
              </div>
              <p
                className={`mt-0.5 text-xs break-words ${estiloOrigen ? '' : enCurso ? 'text-emerald-100' : 'text-ink-500'}`}
                style={estiloOrigen ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
              >
                {evento.tipo_servicio}
                {evento.hora_inicio && evento.hora_fin
                  ? ` · ${formatHora(evento.hora_inicio)} – ${formatHora(evento.hora_fin)}`
                  : ''}
              </p>
              {mostrarJornadaRecreador && textoJornadaOperativa(evento) && (
                <p
                  className={`mt-0.5 text-[10px] break-words ${estiloOrigen ? '' : enCurso ? 'text-emerald-100' : 'text-ink-400'}`}
                  style={estiloOrigen ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
                >
                  {textoJornadaOperativa(evento)}
                </p>
              )}
              {(evento.ciudad || evento.direccion) && (
                <p
                  className={`mt-1 text-[11px] break-words ${estiloOrigen ? '' : enCurso ? 'text-emerald-100' : 'text-ink-400'}`}
                  style={estiloOrigen ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
                >
                  {evento.ciudad || evento.direccion}
                </p>
              )}
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                estiloOrigen
                  ? 'cal-caja-clara'
                  : enCurso
                    ? 'bg-white/15 text-white'
                    : estado === 'finalizada'
                      ? 'bg-[#ECFDF5] text-[#166534]'
                      : sinRec
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : 'bg-[#F0FDF4] text-[#166534]'
              }`}
              style={estiloOrigen ? {
                backgroundColor: '#FFFFFF',
                color: estado === 'finalizada' ? '#166534' : sinRec ? '#B91C1C' : enCurso ? '#1A6B3A' : '#166534',
              } : undefined}
            >
              {enCurso ? '● En curso' : estado === 'finalizada' ? 'Finalizada' : sinRec ? 'Sin recreadores' : 'Programada'}
            </span>
          </div>
        </button>

        {enCurso && !estiloOrigen ? (
          <div data-testid="banda-recreador" className="mt-2.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">
              {coberturaRecreadores(evento).etiqueta}
            </p>
            {coberturaRecreadores(evento).recreadores.length > 0 ? (
              <ul className="mt-1.5 space-y-1.5">
                {coberturaRecreadores(evento).recreadores.map((rec) => (
                  <li key={rec.id || rec.nombre} className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#1A6B3A]">
                      {inicialesNombre(rec.nombre)}
                    </span>
                    <span className="min-w-0 text-sm font-bold leading-tight text-white break-words">
                      {rec.nombre}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm font-bold text-white">Sin recreadores asignados</p>
            )}
          </div>
        ) : (
          <BandaRecreadores
            evento={evento}
            puedeAsignar={puedeAsignar}
            onAsignar={onAsignar}
            onVerDetalle={onVerDetalle}
            origen={origen}
          />
        )}

        {puedeFinalizarse && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onFinalizar(evento)
            }}
            className="mt-2 w-full rounded-md bg-[#16A34A] px-2 py-1.5 text-[11px] font-bold text-white"
          >
            Finalizar
          </button>
        )}
      </article>
    </div>
  )
}

function Franja({ titulo, eventos, extra, ...tarjetaProps }) {
  if (!eventos.length) return null
  return (
    <section className="mt-4" data-testid={`franja-${titulo.toLowerCase()}`}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-400">{titulo}</h3>
        <p className="text-[11px] font-semibold text-ink-400">
          {eventos.length} evento{eventos.length !== 1 ? 's' : ''}
          {extra ? ` · ${extra}` : ''}
        </p>
      </div>
      <div>
        {eventos.map((evento) => (
          <TarjetaTimeline key={evento.id} evento={evento} {...tarjetaProps} />
        ))}
      </div>
    </section>
  )
}

export default function CalendarDayView({
  fecha,
  onFechaChange,
  eventosRango = [],
  eventosDia = [],
  cargando = false,
  puedeAsignar = false,
  puedeCrearSolicitud = false,
  onVerDetalle,
  onAsignar,
  onFinalizar,
  onCrearSolicitud,
  ahora = ahoraBogota(),
  mostrarJornadaRecreador = false,
}) {
  const fechaDate = parseYMD(fecha)
  const hoy = ymdBogota()
  const seleccion = ymdLocal(fechaDate)
  const semana = semanaDe(fechaDate)
  const conEventos = fechasConEventos(eventosRango)
  const { manana, tarde } = agruparFranjas(eventosDia)
  const horas = horasProgramadas(eventosDia)
  const sinAsignar = eventosDia.filter((e) => !coberturaRecreadores(e).completa).length
  const siguiente = proximoDiaConEventos(conEventos, seleccion)

  const irA = (nueva) => onFechaChange?.(parseYMD(nueva))

  return (
    <div className="mx-auto w-full max-w-3xl" data-testid="calendario-dia">
      <div className="flex items-stretch gap-1.5">
        <div className="grid min-w-0 flex-1 grid-cols-7 gap-1" role="list" aria-label="Días de la semana">
          {semana.map((dia, idx) => {
            const key = ymdLocal(dia)
            const activo = key === seleccion
            const esHoy = key === hoy
            const tiene = conEventos.has(key)
            return (
              <button
                key={key}
                type="button"
                role="listitem"
                aria-pressed={activo}
                aria-label={`${DIAS_CORTOS[idx]} ${dia.getDate()}`}
                onClick={() => irA(dia)}
                className={`flex min-h-[52px] min-w-0 flex-col items-center justify-center rounded-xl px-0.5 py-1.5 transition-colors ${
                  activo
                    ? 'bg-[#1A6B3A] text-white shadow-sm'
                    : esHoy
                      ? 'bg-[#F0FDF4] text-[#1A6B3A]'
                      : 'bg-white text-[#0F172A] hover:bg-ink-50'
                }`}
              >
                <span className={`text-[10px] font-bold ${activo ? 'text-white/80' : 'text-ink-400'}`}>
                  {DIAS_CORTOS[idx]}
                </span>
                <span className="text-sm font-bold leading-none">{dia.getDate()}</span>
                <span
                  className={`mt-1 h-1.5 w-1.5 rounded-full ${
                    tiene ? (activo ? 'bg-white' : 'bg-[#16A34A]') : 'bg-transparent'
                  }`}
                  aria-hidden="true"
                />
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => irA(ymdBogota())}
          className="shrink-0 rounded-xl border border-[#E5E7EB] bg-white px-2.5 text-xs font-bold text-[#1A6B3A] hover:bg-[#F0FDF4]"
        >
          Hoy
        </button>
      </div>

      <div className="mt-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-snug text-[#0F172A] break-words sm:text-lg">
            {etiquetaDiaLarga(fechaDate)}
          </h2>
          <p className="mt-0.5 text-xs text-ink-500">
            {eventosDia.length} evento{eventosDia.length !== 1 ? 's' : ''}
            {' · '}
            {formatHorasTotales(horas)}
            {sinAsignar > 0 ? ` · ${sinAsignar} sin asignar` : ''}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="Día anterior"
            onClick={() => irA(addDays(fechaDate, -1))}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-ink-600 hover:bg-ink-50"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Día siguiente"
            onClick={() => irA(addDays(fechaDate, 1))}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-ink-600 hover:bg-ink-50"
          >
            ›
          </button>
        </div>
      </div>

      {cargando ? (
        <p className="py-10 text-center text-sm text-ink-400">Cargando agenda del día…</p>
      ) : eventosDia.length === 0 ? (
        <div className="mt-6 rounded-xl border border-[#E5E7EB] bg-white px-4 py-8 text-center" data-testid="dia-vacio">
          <p className="text-sm font-semibold text-[#0F172A]">No hay eventos programados este día</p>
          <p className="mt-1 text-xs text-ink-400">Puedes ir al próximo día con agenda o crear una solicitud.</p>
          <div className="mt-4 flex flex-col items-stretch justify-center gap-2 sm:flex-row">
            {siguiente && (
              <button
                type="button"
                onClick={() => irA(siguiente)}
                className="rounded-lg bg-[#1A6B3A] px-3 py-2 text-xs font-bold text-white"
              >
                Ir al próximo día con eventos
              </button>
            )}
            {puedeCrearSolicitud && onCrearSolicitud && (
              <button
                type="button"
                onClick={onCrearSolicitud}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold text-[#1A6B3A]"
              >
                Crear solicitud
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <Franja
            titulo="Mañana"
            eventos={manana}
            extra={manana.length && manana.every((e) => e.estado === 'finalizado') ? 'finalizados' : null}
            ahora={ahora}
            puedeAsignar={puedeAsignar}
            onAsignar={onAsignar}
            onVerDetalle={onVerDetalle}
            onFinalizar={onFinalizar}
            mostrarJornadaRecreador={mostrarJornadaRecreador}
          />
          <Franja
            titulo="Tarde"
            eventos={tarde}
            extra={sinAsignar && tarde.some((e) => !coberturaRecreadores(e).completa)
              ? `${tarde.filter((e) => !coberturaRecreadores(e).completa).length} sin asignar`
              : null}
            ahora={ahora}
            puedeAsignar={puedeAsignar}
            onAsignar={onAsignar}
            onVerDetalle={onVerDetalle}
            onFinalizar={onFinalizar}
            mostrarJornadaRecreador={mostrarJornadaRecreador}
          />
        </>
      )}
    </div>
  )
}
