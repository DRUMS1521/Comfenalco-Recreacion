import { useEffect, useMemo, useRef, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import TimePicker from './TimePicker'
import EmpresaAutocomplete from './EmpresaAutocomplete'
import MapPicker from './MapPickerLazy'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import useAuth from '../hooks/useAuth'
import { puedeVerDetalleEmpresas } from '../utils/empresa'
import { puedeElegirTipoCliente as usuarioPuedeElegirTipoCliente } from '../utils/tipoCliente'
import { esCoordinadorDeportes, esSolicitanteArea } from '../utils/roles'
import { opcionesTipoServicio } from '../comercial/constants'
import SolicitudMasivaPanel from './SolicitudMasivaPanel'
import SolicitudEntreAreasForm from './SolicitudEntreAreasForm'
import { MIN_FECHAS_LOTE } from '../utils/recurrenciaMasiva'
import { NOMBRE_ENTRE_AREAS_DEPORTES } from '../utils/entreAreas'

const TIPOS_PUBLICO = ['Infantil', 'Adultos', 'Adulto Mayor', 'Mixto', 'Juvenil', 'Empresarial']
const TIPOS_CLIENTE = [
  { id: 'empresarial', label: 'Empresarial' },
  { id: 'afiliado', label: 'Afiliado' },
  { id: 'particular', label: 'Particular' },
]
const PASOS = [
  { id: 1, label: 'Cliente y sede' },
  { id: 2, label: 'Actividad' },
  { id: 3, label: 'Fecha y horario' },
]
const CAMPOS_PASO_1 = [
  'cedula_cliente', 'nombre_cliente', 'empresa', 'ciudad', 'direccion',
  'contacto', 'telefono_email', 'telefono_email_2', 'sede',
]
const CAMPOS_PASO_2 = [
  'cantidad_recreadores', 'cantidad_personas', 'tipo_publico', 'tipo_servicio', 'observaciones',
]
const CAMPOS_PASO_3 = ['fechas', 'fecha_evento', 'hora_inicio', 'hora_fin']

const initialForm = {
  tipo_cliente: 'empresarial',
  cedula_cliente: '',
  nombre_cliente: '',
  empresa: '',
  empresa_id: null,
  sucursal_id: null,
  fecha_evento: '',
  hora_inicio: '',
  hora_fin: '',
  ciudad: '',
  direccion: '',
  cantidad_recreadores: '',
  cantidad_personas: '',
  tipo_publico: '',
  tipo_servicio: '',
  contacto: '',
  telefono_email: '',
  telefono_email_2: '',
  observaciones: '',
  latitud: null,
  longitud: null,
  asistentes_aprox: '',
}

function Field({ label, required, error, children }) {
  return (
    <div className="min-w-0 max-w-full">
      <label className="field-label">
        {label} {required && <span className="text-red-700">*</span>}
      </label>
      {children}
      {error && <p className="text-red-700 text-xs mt-1">{error}</p>}
    </div>
  )
}

function etiquetaSede(municipio, direccion, fallback) {
  const partes = [municipio, direccion].filter(Boolean)
  return partes.length ? partes.join(' — ') : fallback
}

function textoContacto(valor) {
  return String(valor || '').trim()
}

function datosDeSede(empresa, sucursalId) {
  if (!empresa) return null
  if (!sucursalId) {
    return {
      ciudad: empresa.municipio || '',
      direccion: empresa.direccion || '',
      contacto: empresa.persona_contacto || '',
      telefono_email: empresa.celular || '',
      latitud: empresa.latitud ?? null,
      longitud: empresa.longitud ?? null,
      etiqueta: empresa.nombre || '',
    }
  }
  const suc = (empresa.sucursales || []).find((s) => s.id === Number(sucursalId))
  if (!suc) return null
  return {
    ciudad: suc.municipio || empresa.municipio || '',
    direccion: suc.direccion || empresa.direccion || '',
    contacto: textoContacto(suc.persona_contacto) || empresa.persona_contacto || '',
    telefono_email: textoContacto(suc.celular) || empresa.celular || '',
    latitud: suc.latitud ?? empresa.latitud ?? null,
    longitud: suc.longitud ?? empresa.longitud ?? null,
    etiqueta: suc.etiqueta || etiquetaSede(suc.municipio, suc.direccion, `Sucursal ${suc.id}`),
  }
}

function sucursalDe(empresa, sucursalId) {
  if (!empresa || !sucursalId) return null
  return (empresa.sucursales || []).find((s) => s.id === Number(sucursalId)) || null
}

function sedeTieneUbicacionRegistrada(sede) {
  if (!sede) return false
  if (sede.tiene_ubicacion) return true
  return Boolean(textoContacto(sede.direccion))
}

function sucursalIdPreferida(empresa) {
  if (!empresa) return null
  if (sedeTieneUbicacionRegistrada(empresa)) return null
  const sucursal = (empresa.sucursales || []).find((item) => (
    item.activa !== false && sedeTieneUbicacionRegistrada(item)
  ))
  return sucursal ? sucursal.id : null
}

function sedeTieneDireccionRegistrada({ esPersona, empresaSel, empresaId, sucursalId, detalleEmpresas }) {
  if (esPersona || !empresaSel || !empresaId) return false
  const datos = datosDeSede(empresaSel, sucursalId)
  if (textoContacto(datos?.direccion)) return true
  if (detalleEmpresas) return false
  const sucursal = sucursalDe(empresaSel, sucursalId)
  if (sucursal) return Boolean(textoContacto(sucursal.direccion) || sucursal.tiene_ubicacion)
  return Boolean(textoContacto(empresaSel.direccion) || empresaSel.tiene_ubicacion)
}

function sedeTieneContactoAutomatico({ esPersona, empresaSel, empresaId, sucursalId, detalleEmpresas }) {
  if (esPersona || !empresaSel || !empresaId) return false
  if (detalleEmpresas) {
    const datos = datosDeSede(empresaSel, sucursalId)
    return Boolean(textoContacto(datos?.contacto) && textoContacto(datos?.telefono_email))
  }
  const sucursal = sucursalDe(empresaSel, sucursalId)
  if (sucursal?.tiene_contacto) return true
  return Boolean(empresaSel.tiene_contacto)
}

function datosDifierenDeSede(solicitud, datosSede) {
  if (!solicitud) return false
  if (textoContacto(solicitud.telefono_email_2)) return true
  if (!datosSede) {
    return Boolean(
      textoContacto(solicitud.contacto)
      || textoContacto(solicitud.telefono_email)
      || textoContacto(solicitud.ciudad)
      || textoContacto(solicitud.direccion),
    )
  }
  return (
    textoContacto(solicitud.contacto) !== textoContacto(datosSede.contacto)
    || textoContacto(solicitud.telefono_email) !== textoContacto(datosSede.telefono_email)
    || textoContacto(solicitud.ciudad) !== textoContacto(datosSede.ciudad)
    || textoContacto(solicitud.direccion) !== textoContacto(datosSede.direccion)
  )
}

function fusionarCatalogoSedes(empresa, data) {
  return {
    ...empresa,
    nombre: empresa?.nombre || data?.nombre,
    nit: empresa?.nit || data?.nit,
    sucursales: data?.sucursales || empresa?.sucursales || [],
    tiene_contacto: Boolean(data?.tiene_contacto ?? empresa?.tiene_contacto),
    tiene_ubicacion: Boolean(data?.tiene_ubicacion ?? empresa?.tiene_ubicacion),
    municipio: data?.municipio ?? empresa?.municipio ?? '',
    direccion: data?.direccion ?? empresa?.direccion ?? '',
    latitud: data?.latitud ?? empresa?.latitud ?? null,
    longitud: data?.longitud ?? empresa?.longitud ?? null,
  }
}

function primerPasoConError(errs) {
  if (CAMPOS_PASO_1.some((campo) => errs[campo])) return 1
  if (CAMPOS_PASO_2.some((campo) => errs[campo])) return 2
  if (CAMPOS_PASO_3.some((campo) => errs[campo])) return 3
  return 1
}

function StepperSolicitud({ paso, pasoMax, esEdicion, onIr }) {
  return (
    <nav
      className="mt-3 w-full min-w-0"
      aria-label="Pasos de la solicitud"
      data-testid="stepper-solicitud"
    >
      <ol className="flex w-full min-w-0 items-start justify-between gap-0">
        {PASOS.map((item, index) => {
          const completado = item.id < paso
          const activo = item.id === paso
          const clicable = esEdicion || item.id <= pasoMax
          const lineaActiva = item.id <= paso
          return (
            <li key={item.id} className="flex min-w-0 flex-1 items-start">
              <button
                type="button"
                data-testid={`paso-${item.id}`}
                disabled={!clicable}
                aria-current={activo ? 'step' : undefined}
                onClick={() => clicable && onIr(item.id)}
                className={`flex w-full min-w-0 flex-col items-center gap-1 px-0.5 ${
                  clicable ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                }`}
              >
                <span className="flex w-full items-center">
                  {index > 0 && (
                    <span
                      className={`h-0.5 flex-1 ${lineaActiva || item.id <= paso ? 'bg-[#16A34A]' : 'bg-white/25'}`}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold sm:h-8 sm:w-8 ${
                      completado && !activo
                        ? 'bg-[#16A34A] text-white'
                        : activo
                          ? 'bg-transparent text-white ring-2 ring-[#16A34A] ring-offset-2 ring-offset-ink-900'
                          : 'bg-white/10 text-ink-200 ring-1 ring-white/30'
                    }`}
                  >
                    {completado && !activo ? '✓' : item.id}
                  </span>
                  {index < PASOS.length - 1 && (
                    <span
                      className={`h-0.5 flex-1 ${item.id < paso || esEdicion ? 'bg-[#16A34A]' : 'bg-white/25'}`}
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span
                  className={`w-full px-0.5 text-center text-[10px] font-semibold leading-tight sm:text-xs ${
                    activo ? 'text-white' : 'text-ink-300'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export default function SolicitudModal({ onClose, onSuccess, solicitud = null, modo = 'crear' }) {
  const { user } = useAuth()
  const detalleEmpresas = puedeVerDetalleEmpresas(user)
  const puedeElegirTipoCliente = modo === 'crear' && usuarioPuedeElegirTipoCliente(user)
  const solicitanteArea = esSolicitanteArea(user)
  const coordinadorDeportes = esCoordinadorDeportes(user)
  const esEdicion = modo !== 'crear'
  const [paso, setPaso] = useState(1)
  const [pasoMax, setPasoMax] = useState(esEdicion ? 3 : 1)
  const [eventoInterno, setEventoInterno] = useState(false)
  const [modalidadDeportes, setModalidadDeportes] = useState(null)
  const eligeModalidadDeportes = coordinadorDeportes && modo === 'crear'
  const entreAreas = eligeModalidadDeportes && modalidadDeportes === 'entre_areas'
  const selectorDeportesPendiente = eligeModalidadDeportes && !modalidadDeportes
  const [form, setForm] = useState(() => solicitud ? {
    tipo_cliente: solicitud.tipo_cliente || 'empresarial',
    cedula_cliente: solicitud.cedula_cliente || '',
    nombre_cliente: solicitud.nombre_cliente || '',
    empresa: solicitud.empresa || '',
    empresa_id: solicitud.empresa_id || null,
    sucursal_id: solicitud.sucursal_id || null,
    fecha_evento: solicitud.fecha_evento || '',
    hora_inicio: solicitud.hora_inicio || '',
    hora_fin: solicitud.hora_fin || '',
    ciudad: solicitud.ciudad || '',
    direccion: solicitud.direccion || '',
    cantidad_recreadores: solicitud.cantidad_recreadores || '',
    cantidad_personas: solicitud.cantidad_personas || '',
    tipo_publico: solicitud.tipo_publico || '',
    tipo_servicio: solicitud.tipo_servicio || '',
    contacto: solicitud.contacto || '',
    telefono_email: solicitud.telefono_email || '',
    telefono_email_2: solicitud.telefono_email_2 || '',
    observaciones: solicitud.observaciones || '',
    latitud: solicitud.latitud ?? null,
    longitud: solicitud.longitud ?? null,
    asistentes_aprox: solicitud.asistentes_aprox || '',
  } : initialForm)
  const [empresaSel, setEmpresaSel] = useState(null)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [nota, setNota] = useState('')
  const [editarDatosManual, setEditarDatosManual] = useState(false)
  const [actualizarDatosEmpresa, setActualizarDatosEmpresa] = useState(false)
  const [mapaAbierto, setMapaAbierto] = useState(false)
  const [modoFechas, setModoFechas] = useState('una')
  const [fechasMasivas, setFechasMasivas] = useState([])
  const [patronRecurrencia, setPatronRecurrencia] = useState('')
  const datosEdicionInicializada = useRef(false)
  const [baseline, setBaseline] = useState(() => (solicitud ? {
    tipo_cliente: solicitud.tipo_cliente || 'empresarial',
    cedula_cliente: solicitud.cedula_cliente || '',
    nombre_cliente: solicitud.nombre_cliente || '',
    empresa: solicitud.empresa || '',
    empresa_id: solicitud.empresa_id || null,
    sucursal_id: solicitud.sucursal_id || null,
    fecha_evento: solicitud.fecha_evento || '',
    hora_inicio: solicitud.hora_inicio || '',
    hora_fin: solicitud.hora_fin || '',
    ciudad: solicitud.ciudad || '',
    direccion: solicitud.direccion || '',
    cantidad_recreadores: solicitud.cantidad_recreadores || '',
    cantidad_personas: solicitud.cantidad_personas || '',
    tipo_publico: solicitud.tipo_publico || '',
    tipo_servicio: solicitud.tipo_servicio || '',
    contacto: solicitud.contacto || '',
    telefono_email: solicitud.telefono_email || '',
    telefono_email_2: solicitud.telefono_email_2 || '',
    observaciones: solicitud.observaciones || '',
    latitud: solicitud.latitud ?? null,
    longitud: solicitud.longitud ?? null,
    asistentes_aprox: solicitud.asistentes_aprox || '',
  } : initialForm))
  const idempotencyKey = useState(() => (
    globalThis.crypto?.randomUUID?.() || `sol-${Date.now()}-${Math.random().toString(16).slice(2)}`
  ))[0]
  const isDirty = isFormDirty(form, baseline) || Boolean(nota.trim()) || modoFechas === 'varias' || fechasMasivas.length > 0 || Boolean(modalidadDeportes)

  useEffect(() => {
    if (solicitud?.tipo_cliente === 'afiliado' || solicitud?.tipo_cliente === 'particular') return
    if (!solicitud?.empresa_id && !solicitud?.empresa) return
    const cargar = async () => {
      try {
        if (solicitud.empresa_id) {
          if (detalleEmpresas) {
            const { data } = await api.get(`/empresas/${solicitud.empresa_id}`)
            setEmpresaSel(data)
          } else {
            try {
              const { data } = await api.get(`/empresas/catalogo/${solicitud.empresa_id}/sedes`)
              setEmpresaSel(fusionarCatalogoSedes({
                id: solicitud.empresa_id,
                nombre: solicitud.empresa || data?.nombre,
              }, data))
            } catch {
              setEmpresaSel({ id: solicitud.empresa_id, nombre: solicitud.empresa, sucursales: [] })
            }
          }
          return
        }
        const ruta = detalleEmpresas ? '/empresas/' : '/empresas/catalogo'
        const { data } = await api.get(ruta, { params: { q: solicitud.empresa } })
        const exacta = (data || []).find((e) => e.nombre === solicitud.empresa)
        if (exacta) {
          setEmpresaSel(exacta)
          setForm((prev) => ({ ...prev, empresa_id: exacta.id }))
          setBaseline((prev) => ({ ...prev, empresa_id: exacta.id }))
        }
      } catch {
        /* La solicitud histórica puede no tener empresa registrada. */
      }
    }
    cargar()
  }, [solicitud, detalleEmpresas])

  const sedes = useMemo(() => {
    if (!empresaSel) return []
    const principal = {
      id: 'principal',
      label: detalleEmpresas
        ? `Sede principal · ${etiquetaSede(empresaSel.municipio, empresaSel.direccion, empresaSel.nombre)}`
        : `Sede principal · ${empresaSel.nombre}`,
    }
    const extras = (empresaSel.sucursales || [])
      .filter((s) => s.activa || s.id === form.sucursal_id)
      .map((s) => ({
        id: String(s.id),
        label: detalleEmpresas
          ? `${s.activa ? 'Sucursal' : 'Sucursal inactiva'} · ${etiquetaSede(s.municipio, s.direccion, `Sucursal ${s.id}`)}`
          : (s.etiqueta || `${s.activa ? 'Sucursal' : 'Sucursal inactiva'} ${s.id}`),
      }))
    return [principal, ...extras]
  }, [empresaSel, form.sucursal_id, detalleEmpresas])

  const inputCls = (field) =>
    `field-input ${errors[field] ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`

  const aplicarSede = (empresa, sucursalId) => {
    const datos = datosDeSede(empresa, sucursalId)
    const contactoAutomatico = sedeTieneContactoAutomatico({
      esPersona: false,
      empresaSel: empresa,
      empresaId: empresa?.id,
      sucursalId,
      detalleEmpresas,
    })
    setEditarDatosManual(false)
    setActualizarDatosEmpresa(false)
    setMapaAbierto(false)
    setForm((prev) => ({
      ...prev,
      sucursal_id: sucursalId || null,
      ciudad: datos?.ciudad || '',
      direccion: datos?.direccion || '',
      contacto: detalleEmpresas
        ? (datos ? (datos.contacto || '') : prev.contacto)
        : (contactoAutomatico ? '' : prev.contacto),
      telefono_email: detalleEmpresas
        ? (datos ? (datos.telefono_email || '') : prev.telefono_email)
        : (contactoAutomatico ? '' : prev.telefono_email),
      telefono_email_2: detalleEmpresas || !contactoAutomatico ? prev.telefono_email_2 : '',
      latitud: datos ? (datos.latitud ?? null) : prev.latitud,
      longitud: datos ? (datos.longitud ?? null) : prev.longitud,
    }))
  }

  const tipoCliente = puedeElegirTipoCliente ? (form.tipo_cliente || 'empresarial') : 'empresarial'
  const esPersona = tipoCliente === 'afiliado' || tipoCliente === 'particular'
  const tieneDireccionRegistrada = sedeTieneDireccionRegistrada({
    esPersona,
    empresaSel,
    empresaId: form.empresa_id,
    sucursalId: form.sucursal_id,
    detalleEmpresas,
  })
  const tieneContactoAutomatico = sedeTieneContactoAutomatico({
    esPersona,
    empresaSel,
    empresaId: form.empresa_id,
    sucursalId: form.sucursal_id,
    detalleEmpresas,
  })
  const datosSedeActual = datosDeSede(empresaSel, form.sucursal_id)
  const usaDatosRegistrados = !esPersona && Boolean(form.empresa_id) && Boolean(empresaSel)
  const mostrarTarjetaResumen = usaDatosRegistrados && !editarDatosManual && tieneDireccionRegistrada
  const mostrarCamposUbicacion = esPersona
    || eventoInterno
    || (usaDatosRegistrados && (!tieneDireccionRegistrada || editarDatosManual))
  const mostrarInputsContacto = (
    esPersona
    || eventoInterno
    || usaDatosRegistrados
  ) && !(mostrarTarjetaResumen && tieneContactoAutomatico)
  const mostrarPreguntaGuardarEmpresa = modo === 'crear' && usaDatosRegistrados && (
    editarDatosManual || !tieneDireccionRegistrada
  )
  const nombreSedeActualizar = form.sucursal_id
    ? (datosSedeActual?.etiqueta || empresaSel?.nombre || 'esta sucursal')
    : (empresaSel?.nombre || form.empresa || 'esta empresa')
  const nombreSedeTarjeta = form.sucursal_id
    ? (datosSedeActual?.etiqueta || `Sucursal ${form.sucursal_id}`)
    : 'Sede principal'

  useEffect(() => {
    if (datosEdicionInicializada.current) return
    if (!solicitud || (modo !== 'corregir' && modo !== 'solucionar')) return
    if (!empresaSel) return
    datosEdicionInicializada.current = true
    if (!detalleEmpresas) return
    const datos = datosDeSede(empresaSel, solicitud.sucursal_id)
    if (datosDifierenDeSede(solicitud, datos)) setEditarDatosManual(true)
  }, [solicitud, empresaSel, modo, detalleEmpresas])

  const restaurarDatosEmpresa = () => {
    setEditarDatosManual(false)
    setActualizarDatosEmpresa(false)
    setMapaAbierto(false)
    const datos = datosDeSede(empresaSel, form.sucursal_id)
    if (detalleEmpresas) {
      setForm((prev) => ({
        ...prev,
        ciudad: datos?.ciudad || '',
        direccion: datos?.direccion || '',
        contacto: datos?.contacto || '',
        telefono_email: datos?.telefono_email || '',
        telefono_email_2: '',
        latitud: datos?.latitud ?? null,
        longitud: datos?.longitud ?? null,
      }))
    } else {
      setForm((prev) => ({
        ...prev,
        ciudad: datos?.ciudad || prev.ciudad,
        direccion: datos?.direccion || prev.direccion,
        contacto: '',
        telefono_email: '',
        telefono_email_2: '',
        latitud: datos?.latitud ?? prev.latitud,
        longitud: datos?.longitud ?? prev.longitud,
      }))
    }
    setErrors((prev) => ({
      ...prev,
      ciudad: undefined,
      direccion: undefined,
      contacto: undefined,
      telefono_email: undefined,
      telefono_email_2: undefined,
    }))
  }

  const cambiarTipoCliente = (tipo) => {
    setForm((prev) => ({
      ...prev,
      tipo_cliente: tipo,
      empresa: tipo === 'empresarial' ? prev.empresa : '',
      empresa_id: tipo === 'empresarial' ? prev.empresa_id : null,
      sucursal_id: tipo === 'empresarial' ? prev.sucursal_id : null,
      cedula_cliente: tipo === 'empresarial' ? '' : prev.cedula_cliente,
      nombre_cliente: tipo === 'empresarial' ? '' : prev.nombre_cliente,
    }))
    setMapaAbierto(false)
    if (tipo !== 'empresarial') {
      setEmpresaSel(null)
      setEditarDatosManual(false)
      setActualizarDatosEmpresa(false)
      setModoFechas('una')
      setFechasMasivas([])
      setPatronRecurrencia('')
    }
    setErrors((prev) => ({ ...prev, empresa: undefined, cedula_cliente: undefined, nombre_cliente: undefined, fechas: undefined }))
  }

  const validateEntreAreas = () => {
    const e = {}
    if (!form.fecha_evento) e.fecha_evento = 'Indica la fecha del evento'
    else {
      const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
      if (form.fecha_evento < hoy) e.fecha_evento = 'La fecha del evento no puede ser anterior a hoy'
    }
    if (!form.hora_inicio) e.hora_inicio = 'Indica la hora de inicio'
    if (!form.hora_fin) e.hora_fin = 'Indica la hora de finalización'
    if (form.hora_inicio && form.hora_fin && form.hora_fin <= form.hora_inicio)
      e.hora_fin = 'La hora de fin debe ser mayor a la de inicio'
    if (!form.ciudad.trim()) e.ciudad = 'Indica la ciudad'
    if (!form.direccion.trim()) e.direccion = 'Indica el lugar o escenario'
    if (!form.cantidad_recreadores || Number(form.cantidad_recreadores) <= 0)
      e.cantidad_recreadores = 'La cantidad de recreadores debe ser mayor a 0'
    if (form.asistentes_aprox !== '' && Number(form.asistentes_aprox) < 0)
      e.asistentes_aprox = 'Los asistentes no pueden ser negativos'
    if (!form.tipo_publico) e.tipo_publico = 'Selecciona el tipo de público'
    if (!form.tipo_servicio) e.tipo_servicio = 'Selecciona el tipo de actividad'
    if (!form.contacto.trim()) e.contacto = 'Indica el contacto en sitio'
    if (!form.telefono_email.trim()) e.telefono_email = 'Indica un teléfono de contacto'
    return e
  }

  const validate = () => {
    if (entreAreas) return validateEntreAreas()
    const e = {}
    if (esPersona) {
      if (!form.cedula_cliente.trim()) e.cedula_cliente = 'Indica la cédula'
      if (!form.nombre_cliente.trim()) e.nombre_cliente = 'Indica el nombre completo'
    } else if (!form.empresa.trim()) {
      e.empresa = solicitanteArea
        ? 'Indica la empresa o el nombre del evento interno'
        : 'Selecciona la empresa solicitante'
    }
    if (modo === 'crear' && modoFechas === 'varias' && !esPersona) {
      if (fechasMasivas.length < MIN_FECHAS_LOTE) e.fechas = 'Selecciona al menos 2 fechas'
    } else if (!form.fecha_evento) e.fecha_evento = 'Indica la fecha del evento'
    else if (modo === 'crear') {
      const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
      if (form.fecha_evento < hoy) e.fecha_evento = 'La fecha del evento no puede ser anterior a hoy'
    }
    if (!form.hora_inicio) e.hora_inicio = 'Indica la hora de inicio'
    if (!form.hora_fin) e.hora_fin = 'Indica la hora de finalización'
    if (form.hora_inicio && form.hora_fin && form.hora_fin <= form.hora_inicio)
      e.hora_fin = 'La hora de fin debe ser mayor a la de inicio'
    if (mostrarCamposUbicacion && !form.ciudad.trim()) e.ciudad = 'Indica la ciudad'
    if (mostrarCamposUbicacion && !form.direccion.trim()) e.direccion = 'Indica la dirección del evento'
    if (!form.cantidad_recreadores || Number(form.cantidad_recreadores) <= 0)
      e.cantidad_recreadores = 'La cantidad de recreadores debe ser mayor a 0'
    if (!form.cantidad_personas || Number(form.cantidad_personas) <= 0)
      e.cantidad_personas = 'La cantidad de personas debe ser mayor a 0'
    if (!form.tipo_publico) e.tipo_publico = 'Selecciona el tipo de público'
    if (!form.tipo_servicio) e.tipo_servicio = 'Selecciona el tipo de actividad'
    if (mostrarInputsContacto) {
      if (!form.contacto.trim()) e.contacto = 'Indica la persona de contacto'
      if (!form.telefono_email.trim()) e.telefono_email = 'Indica un teléfono o email'
    }
    return e
  }

  const validatePaso = (numero) => {
    const todos = validate()
    const campos = numero === 1 ? CAMPOS_PASO_1 : numero === 2 ? CAMPOS_PASO_2 : CAMPOS_PASO_3
    return Object.fromEntries(Object.entries(todos).filter(([campo]) => campos.includes(campo)))
  }

  const elegirModalidadDeportes = (modalidad) => {
    setModalidadDeportes(modalidad)
    setErrors({})
    setEmpresaSel(null)
    setEventoInterno(false)
    setPaso(1)
    setPasoMax(1)
    if (modalidad === 'entre_areas') {
      const inicial = {
        ...initialForm,
        ciudad: 'Ibagué',
        contacto: user?.full_name || '',
      }
      setForm(inicial)
      setBaseline(inicial)
    } else {
      setForm(initialForm)
      setBaseline(initialForm)
    }
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const irAPaso = (destino) => {
    if (destino === paso) return
    if (!esEdicion && destino > pasoMax) return
    if (!esEdicion && destino > paso) {
      const errs = validatePaso(paso)
      if (Object.keys(errs).length > 0) {
        setErrors((prev) => ({ ...prev, ...errs }))
        notify.error('Revisa los campos marcados antes de continuar')
        return
      }
    }
    setPaso(destino)
  }

  const avanzar = () => {
    const errs = validatePaso(paso)
    if (Object.keys(errs).length > 0) {
      setErrors((prev) => ({ ...prev, ...errs }))
      notify.error('Revisa los campos marcados antes de continuar')
      return
    }
    const siguiente = Math.min(3, paso + 1)
    setPasoMax((max) => Math.max(max, siguiente))
    setPaso(siguiente)
  }

  const handleSubmit = async (e) => {
    e?.preventDefault?.()
    if (!entreAreas && paso < 3) {
      avanzar()
      return
    }
    const errs = validate()
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      if (!entreAreas) setPaso(primerPasoConError(errs))
      notify.error('Revisa los campos marcados antes de enviar')
      return
    }
    setLoading(true)
    try {
      const payload = {
        ...form,
        tipo_cliente: tipoCliente,
        cantidad_recreadores: Number(form.cantidad_recreadores),
        cantidad_personas: entreAreas
          ? (form.asistentes_aprox === '' ? 0 : Number(form.asistentes_aprox))
          : Number(form.cantidad_personas),
        empresa: entreAreas
          ? `${NOMBRE_ENTRE_AREAS_DEPORTES}${form.direccion.trim() ? ` · ${form.direccion.trim()}` : ''}`
          : (esPersona ? form.nombre_cliente.trim() : form.empresa),
        empresa_id: entreAreas || esPersona ? null : (form.empresa_id || null),
        sucursal_id: entreAreas || esPersona ? null : (form.sucursal_id || null),
        cedula_cliente: esPersona ? form.cedula_cliente.trim() : null,
        nombre_cliente: esPersona ? form.nombre_cliente.trim() : null,
        latitud: form.latitud,
        longitud: form.longitud,
        es_entre_areas: Boolean(entreAreas),
        asistentes_aprox: entreAreas && form.asistentes_aprox !== ''
          ? Number(form.asistentes_aprox)
          : null,
        actualizar_datos_empresa: Boolean(
          modo === 'crear'
          && !esPersona
          && form.empresa_id
          && mostrarPreguntaGuardarEmpresa
          && actualizarDatosEmpresa
        ),
      }
      if (modo === 'corregir' && solicitud) {
        await api.post(`/comercial/solicitudes/${solicitud.id}/corregir`, payload)
        notify.success('Solicitud corregida y reenviada a tu Gestor')
      } else if (modo === 'solucionar' && solicitud) {
        await api.post(`/comercial/solicitudes/${solicitud.id}/solucionar`, { ...payload, nota })
        notify.success('Solicitud solucionada y reenviada a Recreación')
      } else if (modoFechas === 'varias' && !esPersona) {
        await api.post('/solicitudes/masiva', {
          ...payload,
          fecha_evento: fechasMasivas[0]?.fecha,
          fechas: fechasMasivas.map((item) => ({
            fecha: item.fecha,
            hora_inicio: item.hora_inicio || form.hora_inicio,
            hora_fin: item.hora_fin || form.hora_fin,
          })),
          patron_recurrencia: patronRecurrencia || `${fechasMasivas.length} fechas`,
        })
        notify.success(`Solicitud masiva enviada (${fechasMasivas.length} fechas)`)
      } else {
        await api.post('/solicitudes/', payload, { headers: { 'Idempotency-Key': idempotencyKey } })
        notify.success('¡Solicitud enviada exitosamente!')
      }
      onSuccess?.()
      onClose()
    } catch (err) {
      notify.apiError(err, 'No se pudo enviar la solicitud')
    } finally {
      setLoading(false)
    }
  }

  const today = modo === 'crear'
    ? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
    : undefined

  const clienteResumen = esPersona
    ? (form.nombre_cliente || 'Cliente')
    : [form.empresa, form.sucursal_id ? (datosSedeActual?.etiqueta || 'Sucursal') : (empresaSel?.nombre ? 'Sede principal' : '')]
      .filter(Boolean)
      .join(' · ')
  const fechasResumen = modoFechas === 'varias' && !esPersona
    ? `${fechasMasivas.length} fechas`
    : (form.fecha_evento || 'Sin fecha')
  const horarioResumen = form.hora_inicio && form.hora_fin
    ? `${form.hora_inicio}–${form.hora_fin}`
    : ''
  const etiquetaEnvio = loading
    ? null
    : esEdicion
      ? 'Guardar cambios'
      : modoFechas === 'varias' && !esPersona
        ? `Crear ${fechasMasivas.length} solicitudes`
        : 'Crear solicitud'
  const anchoPanel = selectorDeportesPendiente
    ? 'max-w-lg'
    : (modo === 'crear' && modoFechas === 'varias' && !esPersona ? 'max-w-4xl' : 'max-w-3xl')

  return (
    <ModalOverlay
      onClose={onClose}
      isDirty={isDirty}
      isSubmitting={loading}
      className="items-center p-4 sm:p-6"
    >
      {({ requestClose }) => (
      <div
        className={`modal-panel bg-white rounded-md border border-ink-200 w-full ${anchoPanel} max-h-[90dvh] flex flex-col overflow-hidden overflow-x-hidden`}
        data-testid="solicitud-modal-panel"
        data-ancho={selectorDeportesPendiente ? 'compacto' : 'formulario'}
      >
        <div className={`bg-ink-900 border-b-2 border-[#16A34A] rounded-t-md shrink-0 ${selectorDeportesPendiente ? 'px-4 py-3' : 'px-4 py-3 sm:px-5 sm:py-4'}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-white font-bold text-base sm:text-lg">
                {modo === 'corregir' ? 'Corregir y reenviar' : modo === 'solucionar' ? 'Solucionar y reenviar' : 'Solicitar Servicio de Recreación'}
              </h2>
              <p className="text-ink-300 text-xs sm:text-sm">
                {modo === 'corregir'
                  ? `Motivo: ${solicitud?.motivo_devolucion || solicitud?.motivo_congelacion || 'Ajusta los datos y reenvía'}`
                  : modo === 'solucionar'
                    ? `Motivo de Recreación: ${solicitud?.motivo_devolucion || 'Ajusta y reenvía a Recreación'}`
                    : selectorDeportesPendiente
                      ? 'Elige si la solicitud es para una empresa o entre áreas de Comfenalco'
                      : entreAreas
                        ? 'Solicitud interna · Entre áreas (Comfenalco)'
                        : `Paso ${paso} de 3 · ${PASOS[paso - 1].label}`}
              </p>
            </div>
            <button onClick={requestClose} className="text-ink-300 hover:text-white p-2 sm:p-1 -m-1 rounded-md hover:bg-white/10 transition-colors shrink-0">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {!selectorDeportesPendiente && !entreAreas && (
            <StepperSolicitud paso={paso} pasoMax={pasoMax} esEdicion={esEdicion} onIr={irAPaso} />
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden" noValidate>
          <div className={`modal-panel-body overflow-y-auto overflow-x-hidden overscroll-contain flex-1 min-h-0 min-w-0 max-w-full ${selectorDeportesPendiente ? 'p-4' : 'p-4 sm:p-5'}`}>
          {selectorDeportesPendiente ? (
            <div className="grid grid-cols-1 gap-2.5" data-testid="selector-modalidad-deportes">
              {[
                {
                  id: 'empresa',
                  titulo: 'Para empresa',
                  texto: 'Busca la empresa o sucursal, dirección y contacto del evento empresarial.',
                },
                {
                  id: 'entre_areas',
                  titulo: 'Entre áreas (Comfenalco)',
                  texto: 'Solicitud interna de Deportes, sin NIT ni búsqueda comercial.',
                },
              ].map((opcion) => (
                <button
                  key={opcion.id}
                  type="button"
                  data-testid={`modalidad-deportes-${opcion.id}`}
                  onClick={() => elegirModalidadDeportes(opcion.id)}
                  className="w-full min-w-0 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-3 text-left shadow-sm transition-colors hover:border-[#1A6B3A] hover:bg-[#F0FDF4] dark:border-slate-500 dark:bg-slate-800 dark:hover:border-emerald-400 dark:hover:bg-slate-700"
                >
                  <p className="text-sm font-bold text-[#0F172A] dark:text-slate-50">{opcion.titulo}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-slate-200">{opcion.texto}</p>
                </button>
              ))}
            </div>
          ) : entreAreas ? (
            <SolicitudEntreAreasForm
              form={form}
              errors={errors}
              today={today}
              inputCls={inputCls}
              onChange={handleChange}
              onCiudad={(ciudad) => {
                setForm((prev) => ({ ...prev, ciudad }))
                if (errors.ciudad) setErrors((prev) => ({ ...prev, ciudad: undefined }))
              }}
              onHoraInicio={(v) => {
                setForm((prev) => ({ ...prev, hora_inicio: v }))
                if (errors.hora_inicio) setErrors((prev) => ({ ...prev, hora_inicio: undefined }))
              }}
              onHoraFin={(v) => {
                setForm((prev) => ({ ...prev, hora_fin: v }))
                if (errors.hora_fin) setErrors((prev) => ({ ...prev, hora_fin: undefined }))
              }}
            />
          ) : (
          <div className="grid min-w-0 max-w-full grid-cols-1 sm:grid-cols-2 gap-4">

            {paso === 1 && (
              <>
            {puedeElegirTipoCliente && (
              <div className="sm:col-span-2">
                <p className="field-label">Tipo de solicitante</p>
                <div
                  className="grid grid-cols-3 gap-2"
                  role="radiogroup"
                  aria-label="Tipo de solicitante"
                  data-testid="selector-tipo-cliente"
                >
                  {TIPOS_CLIENTE.map((opcion) => {
                    const activo = tipoCliente === opcion.id
                    return (
                      <button
                        key={opcion.id}
                        type="button"
                        role="radio"
                        aria-checked={activo}
                        data-testid={`tipo-cliente-${opcion.id}`}
                        onClick={() => cambiarTipoCliente(opcion.id)}
                        className={`rounded-full px-2 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold border transition-colors ${
                          activo
                            ? 'bg-[#1A6B3A] text-white border-[#1A6B3A]'
                            : 'bg-white text-ink-700 border-ink-200 hover:border-[#1A6B3A] hover:text-[#1A6B3A] dark:bg-slate-800 dark:text-slate-100 dark:border-slate-500 dark:hover:border-emerald-400 dark:hover:text-emerald-300'
                        }`}
                      >
                        {opcion.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {esPersona ? (
              <>
                <Field label="Cédula" required error={errors.cedula_cliente}>
                  <input
                    type="text"
                    name="cedula_cliente"
                    value={form.cedula_cliente}
                    onChange={handleChange}
                    inputMode="numeric"
                    placeholder="Número de cédula"
                    className={inputCls('cedula_cliente')}
                  />
                </Field>
                <Field label="Nombre completo" required error={errors.nombre_cliente}>
                  <input
                    type="text"
                    name="nombre_cliente"
                    value={form.nombre_cliente}
                    onChange={handleChange}
                    placeholder="Nombre y apellidos"
                    className={inputCls('nombre_cliente')}
                  />
                </Field>
              </>
            ) : (
            <div className="sm:col-span-2">
              {solicitanteArea && !coordinadorDeportes && modo === 'crear' && (
                <label className="mb-3 flex items-start gap-2 text-sm text-ink-700">
                  <input
                    type="checkbox"
                    data-testid="solicitud-evento-interno"
                    checked={eventoInterno}
                    onChange={(e) => {
                      const interno = e.target.checked
                      setEventoInterno(interno)
                      setEmpresaSel(null)
                      setEditarDatosManual(false)
                      setActualizarDatosEmpresa(false)
                      setMapaAbierto(false)
                      setForm((prev) => ({
                        ...prev,
                        empresa: interno ? (user?.cargo || 'Evento interno') : '',
                        empresa_id: null,
                        sucursal_id: null,
                      }))
                    }}
                    className="mt-1"
                  />
                  <span>
                    Solicitud interna del área
                    <span className="block text-xs text-ink-400">Úsala cuando no aplique una empresa externa. Puedes consultar el catálogo completo de empresas y sedes.</span>
                  </span>
                </label>
              )}
              <Field label={eventoInterno ? 'Nombre del evento interno' : 'Empresa solicitante'} required error={errors.empresa}>
                {eventoInterno ? (
                  <input
                    type="text"
                    name="empresa"
                    value={form.empresa}
                    onChange={handleChange}
                    placeholder="Ej. Torneo interno de escuelas"
                    className={inputCls('empresa')}
                  />
                ) : (
                <EmpresaAutocomplete
                  value={form.empresa}
                  error={errors.empresa}
                  inputCls={inputCls('empresa')}
                  onChange={(nombre) => {
                    setForm((prev) => ({ ...prev, empresa: nombre }))
                    if (errors.empresa) setErrors((prev) => ({ ...prev, empresa: undefined }))
                  }}
                  onSelect={async (empresa) => {
                    if (!empresa) {
                      setEmpresaSel(null)
                      setEditarDatosManual(false)
                      setActualizarDatosEmpresa(false)
                      setMapaAbierto(false)
                      setForm((prev) => ({ ...prev, empresa_id: null, sucursal_id: null }))
                      return
                    }
                    let detalle = empresa
                    if (empresa.id) {
                      if (detalleEmpresas) {
                        try {
                          const { data } = await api.get(`/empresas/${empresa.id}`)
                          if (data?.id) detalle = data
                        } catch {
                          detalle = empresa
                        }
                      } else {
                        try {
                          const { data } = await api.get(`/empresas/catalogo/${empresa.id}/sedes`)
                          detalle = fusionarCatalogoSedes(empresa, data)
                        } catch {
                          detalle = { ...empresa, sucursales: [] }
                        }
                      }
                    }
                    const sucursalId = sucursalIdPreferida(detalle)
                    setEmpresaSel(detalle)
                    setEditarDatosManual(false)
                    setForm((prev) => ({
                      ...prev,
                      empresa: empresa.nombre,
                      empresa_id: empresa.id,
                      sucursal_id: sucursalId,
                    }))
                    aplicarSede(detalle, sucursalId)
                    if (errors.empresa) setErrors((prev) => ({ ...prev, empresa: undefined }))
                  }}
                />
                )}
              </Field>
            </div>
            )}

            {!esPersona && empresaSel && (
              <div className="sm:col-span-2 rounded-md border-2 border-primary-600 bg-primary-50 p-3">
                <Field label="Sede / Sucursal" error={errors.sede}>
                  <select
                    name="sede"
                    value={form.sucursal_id ? String(form.sucursal_id) : 'principal'}
                    onChange={(e) => {
                      const valor = e.target.value
                      aplicarSede(empresaSel, valor === 'principal' ? null : Number(valor))
                    }}
                    className={inputCls('sede')}
                  >
                    {sedes.map((sede) => (
                      <option key={sede.id} value={sede.id}>{sede.label}</option>
                    ))}
                  </select>
                  <p className="text-xs text-primary-800 mt-1">
                    {detalleEmpresas
                      ? ((empresaSel.sucursales_activas_count || 0) > 0
                        ? `Esta empresa tiene ${empresaSel.sucursales_activas_count} sucursal${empresaSel.sucursales_activas_count !== 1 ? 'es' : ''} activa${empresaSel.sucursales_activas_count !== 1 ? 's' : ''}. Elige la sede de la solicitud.`
                        : 'Elige la sede principal o una sucursal para autocompletar ubicación y contacto.')
                      : 'Elige la sede de la solicitud. Ciudad, dirección y contacto se toman de la sede registrada.'}
                    {' '}Si hace falta, usa Modificar dirección / datos.
                  </p>
                </Field>
              </div>
            )}

            {mostrarTarjetaResumen && (
              <div
                className="sm:col-span-2 rounded-md border border-[#D1D5DB] bg-[#F8FAFC] px-4 py-3 dark:border-slate-500 dark:bg-slate-800"
                data-testid="datos-empresa-resumen"
              >
                <p className="text-sm font-semibold text-[#111827] border-l-2 border-[#1A6B3A] pl-2 dark:border-emerald-400 dark:text-slate-50">
                  {empresaSel?.nombre || form.empresa}
                </p>
                <p className="mt-1 pl-2 text-xs font-semibold uppercase tracking-wide text-[#1A6B3A] dark:text-emerald-300">
                  {nombreSedeTarjeta}
                </p>
                {(textoContacto(form.ciudad) || textoContacto(form.direccion) || textoContacto(datosSedeActual?.ciudad) || textoContacto(datosSedeActual?.direccion)) && (
                  <div className="mt-2 space-y-1 text-sm text-[#111827] dark:text-slate-100" data-testid="datos-empresa-ubicacion">
                    <p>
                      <span className="font-semibold">Ciudad / Municipio: </span>
                      {form.ciudad || datosSedeActual?.ciudad || '—'}
                    </p>
                    <p>
                      <span className="font-semibold">Dirección: </span>
                      {form.direccion || datosSedeActual?.direccion || '—'}
                    </p>
                  </div>
                )}
                {(tieneContactoAutomatico || (detalleEmpresas && (textoContacto(form.contacto) || textoContacto(form.telefono_email)))) && (
                  <div className="mt-1 space-y-1 text-sm text-[#111827] dark:text-slate-100" data-testid="datos-empresa-contacto">
                    {detalleEmpresas ? (
                      <>
                        <p>
                          <span className="font-semibold">Persona de contacto: </span>
                          {form.contacto || datosSedeActual?.contacto}
                        </p>
                        <p>
                          <span className="font-semibold">Teléfono / Celular: </span>
                          {form.telefono_email || datosSedeActual?.telefono_email}
                        </p>
                      </>
                    ) : (
                      <p>Contacto registrado en la empresa (se adjunta automáticamente)</p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className="mt-3 inline-flex items-center rounded-md border border-[#1A6B3A] bg-white px-3 py-1.5 text-sm font-semibold text-[#1A6B3A] hover:bg-[#F0FDF4] dark:border-emerald-400 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-slate-700"
                  data-testid="modificar-direccion-datos"
                  onClick={() => {
                    setEditarDatosManual(true)
                    setActualizarDatosEmpresa(false)
                    setMapaAbierto(false)
                  }}
                >
                  Modificar dirección / datos
                </button>
              </div>
            )}

            {usaDatosRegistrados && editarDatosManual && tieneDireccionRegistrada && (
              <div className="sm:col-span-2">
                <button
                  type="button"
                  className="text-sm font-semibold text-[#1A6B3A] hover:underline dark:text-emerald-300"
                  onClick={restaurarDatosEmpresa}
                >
                  Volver a los datos registrados
                </button>
              </div>
            )}

            {mostrarCamposUbicacion && (
              <Field label="Ciudad" required error={errors.ciudad}>
                <input type="text" name="ciudad" value={form.ciudad} onChange={handleChange}
                  placeholder="Ej: Ibagué" className={inputCls('ciudad')} />
              </Field>
            )}

            {mostrarCamposUbicacion && (
              <Field label="Dirección del evento" required error={errors.direccion}>
                <input type="text" name="direccion" value={form.direccion} onChange={handleChange}
                  placeholder="Calle, barrio, instalación..." className={inputCls('direccion')} />
              </Field>
            )}

            {mostrarCamposUbicacion && (
              <div className="sm:col-span-2">
                <button
                  type="button"
                  className="inline-flex items-center rounded-md border border-ink-200 bg-white px-3 py-1.5 text-sm font-semibold text-ink-700 hover:border-[#1A6B3A] hover:text-[#1A6B3A] dark:border-slate-500 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-emerald-400 dark:hover:text-emerald-300"
                  data-testid="ubicar-en-el-mapa"
                  onClick={() => setMapaAbierto((abierto) => !abierto)}
                >
                  {mapaAbierto ? 'Ocultar mapa' : 'Ubicar en el mapa'}
                </button>
                {mapaAbierto && (
                  <div className="mt-3">
                    <Field label="Ubicación en el mapa">
                      <MapPicker
                        municipio={form.ciudad}
                        direccion={form.direccion}
                        latitud={form.latitud}
                        longitud={form.longitud}
                        onDireccionChange={(direccion) => setForm((prev) => ({ ...prev, direccion }))}
                        onCoordsChange={(latitud, longitud) => setForm((prev) => ({ ...prev, latitud, longitud }))}
                      />
                    </Field>
                  </div>
                )}
              </div>
            )}

            {mostrarPreguntaGuardarEmpresa && (
              <div
                className="sm:col-span-2 rounded-md border border-[#D1D5DB] bg-[#F8FAFC] px-4 py-3 dark:border-slate-500 dark:bg-slate-800"
                data-testid="pregunta-guardar-datos-empresa"
              >
                <p className="text-sm font-semibold text-[#111827] dark:text-slate-50">
                  ¿Quieres guardar estos cambios en esta empresa / sucursal?
                </p>
                <div
                  className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"
                  role="radiogroup"
                  aria-label="¿Quieres guardar estos cambios en esta empresa / sucursal?"
                >
                  {[
                    { id: false, label: 'Solo para este evento', testid: 'guardar-solo-evento' },
                    {
                      id: true,
                      label: `Guardar y actualizar en ${nombreSedeActualizar}`,
                      testid: 'guardar-actualizar-empresa',
                    },
                  ].map((opcion) => {
                    const activo = actualizarDatosEmpresa === opcion.id
                    return (
                      <button
                        key={String(opcion.id)}
                        type="button"
                        role="radio"
                        aria-checked={activo}
                        data-testid={opcion.testid}
                        onClick={() => setActualizarDatosEmpresa(opcion.id)}
                        className={`rounded-md px-3 py-2 text-left text-xs sm:text-sm font-semibold border transition-colors ${
                          activo
                            ? 'bg-[#1A6B3A] text-white border-[#1A6B3A] dark:bg-emerald-600 dark:border-emerald-500'
                            : 'bg-white text-ink-700 border-ink-200 hover:border-[#1A6B3A] hover:text-[#1A6B3A] dark:bg-slate-900 dark:text-slate-100 dark:border-slate-500 dark:hover:border-emerald-400 dark:hover:text-emerald-300'
                        }`}
                      >
                        {opcion.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {mostrarInputsContacto && (
              <>
                <Field label="Persona de contacto" required error={errors.contacto}>
                  <input type="text" name="contacto" value={form.contacto} onChange={handleChange}
                    placeholder="Nombre completo" className={inputCls('contacto')} />
                </Field>
                <Field label="Teléfono o email" required error={errors.telefono_email}>
                  <input type="text" name="telefono_email" value={form.telefono_email} onChange={handleChange}
                    placeholder="3XX XXX XXXX o correo" className={inputCls('telefono_email')} />
                </Field>
                <Field label="Teléfono o email adicional" error={errors.telefono_email_2}>
                  <input type="text" name="telefono_email_2" value={form.telefono_email_2} onChange={handleChange}
                    placeholder="Opcional" className={inputCls('telefono_email_2')} />
                </Field>
              </>
            )}
              </>
            )}

            {paso === 2 && (
              <>
            <Field label="Cantidad de recreadores" required error={errors.cantidad_recreadores}>
              <input type="number" name="cantidad_recreadores" value={form.cantidad_recreadores}
                onChange={handleChange} min="1" placeholder="Ej: 2" className={inputCls('cantidad_recreadores')} />
            </Field>

            <Field label="Cantidad de personas" required error={errors.cantidad_personas}>
              <input type="number" name="cantidad_personas" value={form.cantidad_personas}
                onChange={handleChange} min="1" placeholder="Ej: 50" className={inputCls('cantidad_personas')} />
            </Field>

            <Field label="Tipo de público" required error={errors.tipo_publico}>
              <select name="tipo_publico" value={form.tipo_publico} onChange={handleChange} className={inputCls('tipo_publico')}>
                <option value="">Seleccionar...</option>
                {TIPOS_PUBLICO.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>

            <Field label="Tipo de actividad" required error={errors.tipo_servicio}>
              <select
                name="tipo_servicio"
                data-testid="tipo-actividad"
                value={form.tipo_servicio}
                onChange={handleChange}
                className={inputCls('tipo_servicio')}
              >
                <option value="">Seleccionar...</option>
                {opcionesTipoServicio(form.tipo_servicio).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>

            <div className="sm:col-span-2">
              <Field label="Observaciones" error={errors.observaciones}>
                <textarea name="observaciones" value={form.observaciones} onChange={handleChange}
                  rows={3} placeholder="Información adicional relevante para el evento..."
                  className="field-input resize-none" />
              </Field>
            </div>

            {modo === 'solucionar' && (
              <div className="sm:col-span-2">
                <Field label="Nota para Recreación">
                  <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2}
                    placeholder="Qué se ajustó" className="field-input resize-none" />
                </Field>
              </div>
            )}
              </>
            )}

            {paso === 3 && (
              <>
            {modo === 'crear' && !solicitanteArea && !esPersona && (
              <div className="sm:col-span-2">
                <p className="field-label">Fechas del evento</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cantidad de fechas" data-testid="toggle-modo-fechas">
                  {[
                    { id: 'una', label: 'Una fecha' },
                    { id: 'varias', label: 'Varias fechas' },
                  ].map((opcion) => {
                    const activo = modoFechas === opcion.id
                    return (
                      <button
                        key={opcion.id}
                        type="button"
                        role="radio"
                        aria-checked={activo}
                        data-testid={`modo-fechas-${opcion.id}`}
                        onClick={() => setModoFechas(opcion.id)}
                        className={`rounded-full px-3 py-1.5 text-xs sm:text-sm font-semibold border ${
                          activo
                            ? 'bg-[#1A6B3A] text-white border-[#1A6B3A]'
                            : 'bg-white text-ink-700 border-ink-200 hover:border-[#1A6B3A] hover:text-[#1A6B3A]'
                        }`}
                      >
                        {opcion.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {modo === 'crear' && modoFechas === 'varias' && !esPersona ? (
              <>
                <SolicitudMasivaPanel
                  horaInicio={form.hora_inicio}
                  horaFin={form.hora_fin}
                  fechas={fechasMasivas}
                  onChangeFechas={setFechasMasivas}
                  patron={patronRecurrencia}
                  onChangePatron={setPatronRecurrencia}
                />
                {errors.fechas && <p className="sm:col-span-2 text-red-700 text-xs">{errors.fechas}</p>}
              </>
            ) : (
            <Field label="Fecha del evento" required error={errors.fecha_evento}>
              <input type="date" name="fecha_evento" value={form.fecha_evento} onChange={handleChange}
                min={today}
                className={inputCls('fecha_evento')} />
            </Field>
            )}

            <Field label="Hora de inicio" required error={errors.hora_inicio}>
              <TimePicker
                value={form.hora_inicio}
                hasError={!!errors.hora_inicio}
                onChange={v => {
                  setForm(prev => ({ ...prev, hora_inicio: v }))
                  if (errors.hora_inicio) setErrors(prev => ({ ...prev, hora_inicio: undefined }))
                }}
              />
            </Field>

            <Field label="Hora de finalización" required error={errors.hora_fin}>
              <TimePicker
                value={form.hora_fin}
                hasError={!!errors.hora_fin}
                onChange={v => {
                  setForm(prev => ({ ...prev, hora_fin: v }))
                  if (errors.hora_fin) setErrors(prev => ({ ...prev, hora_fin: undefined }))
                }}
              />
            </Field>
              </>
            )}
          </div>
          )}
          </div>

          {paso === 3 && !entreAreas && !selectorDeportesPendiente && (
            <div
              className="mx-4 mb-0 mt-0 shrink-0 rounded-md border border-[#D1D5DB] border-l-4 border-l-[#16A34A] bg-[#F8FAFC] px-3 py-2 text-xs sm:mx-5 sm:text-sm dark:border-slate-500 dark:border-l-[#22C55E] dark:bg-slate-800"
              data-testid="resumen-solicitud"
            >
              <p className="font-semibold text-[#111827] dark:text-slate-50">
                {clienteResumen || 'Cliente pendiente'}
                {' · '}
                {form.tipo_servicio || 'Actividad pendiente'}
                {' · '}
                {fechasResumen}
                {horarioResumen ? ` · ${horarioResumen}` : ''}
              </p>
              {actualizarDatosEmpresa && mostrarPreguntaGuardarEmpresa && (
                <p className="mt-0.5 text-[11px] text-[#166534] dark:text-emerald-300">
                  También se actualizará la sede de {nombreSedeActualizar}.
                </p>
              )}
            </div>
          )}

          <div className={`flex shrink-0 flex-row items-center justify-between gap-2 border-t border-ink-200 bg-white py-3 dark:border-slate-600 dark:bg-slate-900 ${selectorDeportesPendiente ? 'px-4' : 'px-4 sm:px-5'}`}>
            <button type="button" onClick={requestClose} disabled={loading} className={BTN_CANCEL}>
              Cancelar
            </button>
            <div className="flex items-center gap-2">
              {eligeModalidadDeportes && modalidadDeportes && (
                <button
                  type="button"
                  onClick={() => {
                    setModalidadDeportes(null)
                    setForm(initialForm)
                    setBaseline(initialForm)
                    setErrors({})
                    setPaso(1)
                  }}
                  disabled={loading}
                  className="btn-secondary"
                >
                  Cambiar modalidad
                </button>
              )}
              {!selectorDeportesPendiente && !entreAreas && paso > 1 && (
                <button
                  type="button"
                  onClick={() => setPaso((actual) => Math.max(1, actual - 1))}
                  disabled={loading}
                  className="btn-secondary"
                >
                  ← Atrás
                </button>
              )}
              {selectorDeportesPendiente ? null : entreAreas || paso >= 3 ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSubmit({ preventDefault() {} })}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-[#16A34A] bg-[#16A34A] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:border-[#15803D] hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {loading ? (
                    <><ComfenalcoLoader size="sm" tone="onPrimary" />Enviando...</>
                  ) : (entreAreas ? 'Crear solicitud' : etiquetaEnvio)}
                </button>
              ) : (
                <button type="button" onClick={avanzar} disabled={loading} className="btn-primary">
                  Siguiente →
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
