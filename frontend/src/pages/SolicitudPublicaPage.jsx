import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import publicApi from '../services/publicApi'
import { getErrorMessage } from '../utils/apiError'
import { horaFinMayor } from '../utils/enlacePublico'
import { TIPOS_SERVICIO } from '../comercial/constants'
import logo from '../assets/logo-comfenalco.svg'

const VACIO = {
  nombre: '',
  area: '',
  fecha_evento: '',
  hora_inicio: '',
  hora_fin: '',
  ciudad: '',
  direccion: '',
  tipo_servicio: '',
  contacto: '',
  telefono_email: '',
  observaciones: '',
  sitio_web: '',
}

function hoyBogota() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

function Campo({ id, label, children, error }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#334155]">
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-[#B91C1C]">{error}</p>}
    </div>
  )
}

const inputCls = 'w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#1A6B3A] focus:ring-1 focus:ring-[#1A6B3A]'

export default function SolicitudPublicaPage() {
  const { token } = useParams()
  const [cargando, setCargando] = useState(true)
  const [activo, setActivo] = useState(false)
  const [tipos, setTipos] = useState(TIPOS_SERVICIO)
  const [form, setForm] = useState(VACIO)
  const [errores, setErrores] = useState({})
  const [enviando, setEnviando] = useState(false)
  const [confirmacion, setConfirmacion] = useState(null)
  const [errorEnvio, setErrorEnvio] = useState('')

  const consultar = async () => {
    setCargando(true)
    try {
      const { data } = await publicApi.get(`/publico/enlaces/${token}`)
      setActivo(Boolean(data?.activo))
      if (Array.isArray(data?.tipos_actividad) && data.tipos_actividad.length) {
        setTipos(data.tipos_actividad)
      }
    } catch {
      setActivo(false)
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => {
    consultar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const setCampo = (campo, valor) => {
    setForm((prev) => ({ ...prev, [campo]: valor }))
  }

  const validar = () => {
    const next = {}
    if (!form.nombre.trim()) next.nombre = 'Indica el nombre de quien solicita'
    if (!form.area.trim()) next.area = 'Indica el área o dependencia'
    if (!form.fecha_evento) next.fecha_evento = 'Indica la fecha del evento'
    if (!form.hora_inicio) next.hora_inicio = 'Indica la hora de inicio'
    if (!form.hora_fin) next.hora_fin = 'Indica la hora de fin'
    if (form.hora_inicio && form.hora_fin && !horaFinMayor(form.hora_inicio, form.hora_fin)) {
      next.hora_fin = 'La hora de fin debe ser mayor a la de inicio'
    }
    if (!form.ciudad.trim()) next.ciudad = 'Indica la ciudad'
    if (!form.direccion.trim()) next.direccion = 'Indica la dirección o el escenario'
    if (!form.tipo_servicio) next.tipo_servicio = 'Selecciona el tipo de actividad'
    if (!form.contacto.trim()) next.contacto = 'Indica la persona de contacto'
    if (!form.telefono_email.trim()) next.telefono_email = 'Indica un teléfono o correo'
    setErrores(next)
    return Object.keys(next).length === 0
  }

  const enviar = async (e) => {
    e.preventDefault()
    setErrorEnvio('')
    if (!validar()) return
    setEnviando(true)
    try {
      const { data } = await publicApi.post(`/publico/enlaces/${token}/solicitudes`, form)
      if (!data?.radicado) {
        setConfirmacion({ radicado: null, resumen: form })
        return
      }
      setConfirmacion(data)
    } catch (err) {
      if (err.response?.status === 410) {
        setActivo(false)
        return
      }
      setErrorEnvio(getErrorMessage(err, 'No se pudo radicar la solicitud'))
    } finally {
      setEnviando(false)
    }
  }

  const otra = () => {
    setConfirmacion(null)
    setForm(VACIO)
    setErrores({})
    consultar()
  }

  const resumen = confirmacion?.resumen || form
  const minFecha = useMemo(() => hoyBogota(), [])

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]" data-testid="solicitud-publica-page">
      <header className="bg-[#0F172A] border-b-2 border-[#1A6B3A]">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4">
          <img src={logo} alt="Comfenalco Tolima" className="h-10 w-10 rounded-md bg-white p-1" />
          <div>
            <p className="text-sm font-bold text-white">Comfenalco Tolima</p>
            <p className="text-xs text-slate-300">Solicitud de servicio de recreación</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
        {cargando ? (
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 text-sm text-[#334155]" data-testid="publico-cargando">
            Verificando el enlace…
          </div>
        ) : !activo ? (
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8" data-testid="enlace-inactivo">
            <h1 className="text-xl font-bold text-[#0F172A]">Este enlace ya no está activo</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#334155]">
              El enlace venció, fue revocado o no existe. Solicita uno nuevo a Recreación para radicar tu solicitud.
            </p>
          </div>
        ) : confirmacion ? (
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8" data-testid="confirmacion-radicado">
            <p className="text-xs font-bold uppercase tracking-wide text-[#1A6B3A]">Solicitud radicada</p>
            <h1 className="mt-1 text-2xl font-bold text-[#0F172A]">
              {confirmacion.radicado ? `Radicado #${confirmacion.radicado}` : 'Solicitud recibida'}
            </h1>
            <p className="mt-2 text-sm text-[#334155]">
              Recreación recibió tu solicitud y la revisará para programarla.
            </p>
            <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                ['Nombre', resumen.nombre],
                ['Área', resumen.area],
                ['Fecha', resumen.fecha_evento],
                ['Horario', `${resumen.hora_inicio} – ${resumen.hora_fin}`],
                ['Lugar', `${resumen.ciudad} · ${resumen.direccion}`],
                ['Actividad', resumen.tipo_servicio],
                ['Contacto', `${resumen.contacto} · ${resumen.telefono_email}`],
                ['Observaciones', resumen.observaciones || '—'],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">{label}</dt>
                  <dd className="text-sm font-medium text-[#0F172A]">{value}</dd>
                </div>
              ))}
            </dl>
            <button
              type="button"
              onClick={otra}
              className="mt-6 inline-flex rounded-md bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1A6B3A]"
              data-testid="btn-otra-solicitud"
            >
              Radicar otra solicitud
            </button>
          </div>
        ) : (
          <form onSubmit={enviar} className="relative rounded-xl border border-[#E5E7EB] bg-white p-5 sm:p-7 space-y-4" data-testid="form-solicitud-publica" noValidate>
            <div>
              <h1 className="text-xl font-bold text-[#0F172A]">Radicar solicitud</h1>
              <p className="mt-1 text-sm text-[#334155]">
                Completa los datos del evento. Recreación confirmará la programación.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Campo id="nombre" label="Nombre" error={errores.nombre}>
                <input id="nombre" className={inputCls} value={form.nombre} onChange={(e) => setCampo('nombre', e.target.value)} data-testid="campo-nombre" />
              </Campo>
              <Campo id="area" label="Área" error={errores.area}>
                <input id="area" className={inputCls} value={form.area} onChange={(e) => setCampo('area', e.target.value)} data-testid="campo-area" />
              </Campo>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Campo id="fecha_evento" label="Fecha" error={errores.fecha_evento}>
                <input id="fecha_evento" type="date" min={minFecha} className={inputCls} value={form.fecha_evento} onChange={(e) => setCampo('fecha_evento', e.target.value)} data-testid="campo-fecha" />
              </Campo>
              <Campo id="hora_inicio" label="Hora de inicio" error={errores.hora_inicio}>
                <input id="hora_inicio" type="time" className={inputCls} value={form.hora_inicio} onChange={(e) => setCampo('hora_inicio', e.target.value)} data-testid="campo-hora-inicio" />
              </Campo>
              <Campo id="hora_fin" label="Hora de fin" error={errores.hora_fin}>
                <input id="hora_fin" type="time" className={inputCls} value={form.hora_fin} onChange={(e) => setCampo('hora_fin', e.target.value)} data-testid="campo-hora-fin" />
              </Campo>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Campo id="ciudad" label="Ciudad" error={errores.ciudad}>
                <input id="ciudad" className={inputCls} value={form.ciudad} onChange={(e) => setCampo('ciudad', e.target.value)} data-testid="campo-ciudad" />
              </Campo>
              <Campo id="direccion" label="Dirección o escenario" error={errores.direccion}>
                <input id="direccion" className={inputCls} value={form.direccion} onChange={(e) => setCampo('direccion', e.target.value)} data-testid="campo-direccion" />
              </Campo>
            </div>

            <Campo id="tipo_servicio" label="Tipo de actividad" error={errores.tipo_servicio}>
              <select id="tipo_servicio" className={inputCls} value={form.tipo_servicio} onChange={(e) => setCampo('tipo_servicio', e.target.value)} data-testid="campo-tipo">
                <option value="">Selecciona una actividad</option>
                {tipos.map((tipo) => (
                  <option key={tipo} value={tipo}>{tipo}</option>
                ))}
              </select>
            </Campo>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Campo id="contacto" label="Persona de contacto" error={errores.contacto}>
                <input id="contacto" className={inputCls} value={form.contacto} onChange={(e) => setCampo('contacto', e.target.value)} data-testid="campo-contacto" />
              </Campo>
              <Campo id="telefono_email" label="Teléfono o correo" error={errores.telefono_email}>
                <input id="telefono_email" className={inputCls} value={form.telefono_email} onChange={(e) => setCampo('telefono_email', e.target.value)} data-testid="campo-telefono" />
              </Campo>
            </div>

            <Campo id="observaciones" label="Observaciones (opcional)">
              <textarea id="observaciones" rows={3} className={inputCls} value={form.observaciones} onChange={(e) => setCampo('observaciones', e.target.value)} data-testid="campo-observaciones" />
            </Campo>

            <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
              <label htmlFor="sitio_web">Sitio web</label>
              <input
                id="sitio_web"
                name="sitio_web"
                tabIndex={-1}
                autoComplete="off"
                value={form.sitio_web}
                onChange={(e) => setCampo('sitio_web', e.target.value)}
                data-testid="campo-honeypot"
              />
            </div>

            {errorEnvio && <p className="text-sm text-[#B91C1C]">{errorEnvio}</p>}

            <button
              type="submit"
              disabled={enviando}
              className="inline-flex w-full items-center justify-center rounded-md bg-[#16A34A] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1A6B3A] disabled:opacity-50 sm:w-auto"
              data-testid="btn-enviar-solicitud"
            >
              {enviando ? 'Enviando…' : 'Enviar solicitud'}
            </button>
          </form>
        )}
      </main>
    </div>
  )
}
