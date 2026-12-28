import { useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { getErrorMessage } from '../utils/apiError'
import { validarNit } from '../utils/nit'
import { validarCelular } from '../utils/celular'
import { esMunicipioTolima } from '../data/municipiosTolima'
import FieldMessage, { fieldErrorCls } from './ui/FieldMessage'
import MunicipioSelect from './MunicipioSelect'
import MapPicker from './MapPickerLazy'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'
import ComfenalcoLoader from './ui/ComfenalcoLoader'

const VACIA = {
  nombre: '',
  nit: '',
  direccion: '',
  municipio: '',
  persona_contacto: '',
  celular: '',
  observacion: '',
  latitud: null,
  longitud: null,
}

const SUCURSAL_VACIA = {
  direccion: '',
  municipio: '',
  persona_contacto: '',
  celular: '',
  latitud: null,
  longitud: null,
}

function validarSucursal(item, idx) {
  const e = {}
  if (!item.direccion.trim()) e[`suc_${idx}_direccion`] = 'Indica la dirección de la sucursal'
  if (!item.municipio) e[`suc_${idx}_municipio`] = 'Selecciona un municipio del Tolima'
  else if (!esMunicipioTolima(item.municipio)) e[`suc_${idx}_municipio`] = 'El municipio debe ser uno de los 47 del Tolima'
  if (!item.persona_contacto.trim()) e[`suc_${idx}_persona_contacto`] = 'Indica la persona de contacto de la sucursal'
  const cel = validarCelular(item.celular)
  if (cel) e[`suc_${idx}_celular`] = cel
  return e
}

export default function EmpresaModal({ empresa = null, onClose, onSuccess }) {
  const editando = Boolean(empresa?.id)
  const [form, setForm] = useState(() => ({
    ...VACIA,
    nombre: empresa?.nombre || '',
    nit: empresa?.nit || '',
    direccion: empresa?.direccion || '',
    municipio: empresa?.municipio || '',
    persona_contacto: empresa?.persona_contacto || '',
    celular: empresa?.celular || '',
    observacion: empresa?.observacion || '',
    latitud: empresa?.latitud ?? null,
    longitud: empresa?.longitud ?? null,
  }))
  const [sucursales, setSucursales] = useState([])
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [initialForm] = useState(() => ({
    ...VACIA,
    nombre: empresa?.nombre || '',
    nit: empresa?.nit || '',
    direccion: empresa?.direccion || '',
    municipio: empresa?.municipio || '',
    persona_contacto: empresa?.persona_contacto || '',
    celular: empresa?.celular || '',
    observacion: empresa?.observacion || '',
    latitud: empresa?.latitud ?? null,
    longitud: empresa?.longitud ?? null,
  }))
  const isDirty = isFormDirty(form, initialForm) || sucursales.length > 0

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
    if (errors[name]) setErrors((er) => ({ ...er, [name]: '' }))
  }

  const setSucursal = (idx, campo, valor) => {
    setSucursales((lista) => lista.map((s, i) => (i === idx ? { ...s, [campo]: valor } : s)))
    const key = `suc_${idx}_${campo}`
    if (errors[key]) setErrors((er) => ({ ...er, [key]: '' }))
  }

  const validate = () => {
    const e = {}
    if (!form.nombre.trim()) e.nombre = 'Indica el nombre de la empresa'
    const nitError = validarNit(form.nit)
    if (nitError) e.nit = nitError
    if (!form.direccion.trim()) e.direccion = 'Indica la dirección de la empresa'
    if (!form.municipio) e.municipio = 'Selecciona un municipio del Tolima'
    else if (!esMunicipioTolima(form.municipio)) e.municipio = 'El municipio debe ser uno de los 47 del Tolima'
    if (!form.persona_contacto.trim()) e.persona_contacto = 'Indica la persona de contacto'
    const cel = validarCelular(form.celular)
    if (cel) e.celular = cel
    sucursales.forEach((item, idx) => Object.assign(e, validarSucursal(item, idx)))
    return e
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setLoading(true)
    try {
      const payload = {
        nombre: form.nombre.trim(),
        nit: form.nit.trim(),
        direccion: form.direccion.trim(),
        municipio: form.municipio,
        persona_contacto: form.persona_contacto.trim(),
        celular: form.celular.trim(),
        observacion: form.observacion.trim() || null,
        latitud: form.latitud,
        longitud: form.longitud,
      }
      if (editando) {
        await api.put(`/empresas/${empresa.id}`, payload)
        for (const item of sucursales) {
          await api.post(`/empresas/${empresa.id}/sucursales`, {
            direccion: item.direccion.trim(),
            municipio: item.municipio,
            persona_contacto: item.persona_contacto.trim(),
            celular: item.celular.trim(),
            latitud: item.latitud,
            longitud: item.longitud,
          })
        }
        notify.success('Empresa actualizada correctamente')
      } else {
        await api.post('/empresas/', {
          ...payload,
          sucursales: sucursales.map((item) => ({
            direccion: item.direccion.trim(),
            municipio: item.municipio,
            persona_contacto: item.persona_contacto.trim(),
            celular: item.celular.trim(),
            latitud: item.latitud,
            longitud: item.longitud,
          })),
        })
        notify.success('Empresa registrada correctamente')
      }
      onSuccess()
      onClose()
    } catch (err) {
      const mensaje = getErrorMessage(err, editando ? 'No se pudo actualizar la empresa' : 'No se pudo registrar la empresa')
      if (/NIT/i.test(mensaje)) setErrors((prev) => ({ ...prev, nit: mensaje }))
      notify.apiError(err, editando ? 'No se pudo actualizar la empresa' : 'No se pudo registrar la empresa')
    } finally {
      setLoading(false)
    }
  }

  return (
    <ModalOverlay
      onClose={onClose}
      isDirty={isDirty}
      isSubmitting={loading}
      className="items-center p-4 sm:p-6"
    >
      {({ requestClose }) => (
      <div className="modal-panel bg-white rounded-md border border-ink-200 w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden overflow-x-hidden">
        <div className="bg-ink-900 border-b-2 border-[#16A34A] px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 bg-white/10 rounded-md flex items-center justify-center shrink-0">
              <svg className="w-5 h-5 text-[#16A34A]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            </div>
            <div className="min-w-0">
              <h2 className="text-white font-bold text-base leading-tight">
                {editando ? 'Editar empresa' : 'Registrar Empresa'}
              </h2>
              <p className="text-ink-300 text-xs">Sede principal y sucursales en el Tolima</p>
            </div>
          </div>
          <button onClick={requestClose} className="text-ink-300 hover:text-white transition-colors p-1 rounded-md hover:bg-white/10">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 px-5 py-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain" noValidate>
          <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="field-label">
                Nombre de la empresa <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                name="nombre"
                value={form.nombre}
                onChange={handleChange}
                placeholder="Ej: Seguros del Estado S.A."
                className={fieldErrorCls(!!errors.nombre)}
              />
              <FieldMessage error={errors.nombre} />
            </div>

            <div>
              <label className="field-label">
                NIT <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                name="nit"
                value={form.nit}
                onChange={handleChange}
                placeholder="Ej: 900123456-7"
                className={fieldErrorCls(!!errors.nit)}
              />
              <FieldMessage error={errors.nit} />
            </div>

            <div>
              <label className="field-label">
                Municipio <span className="text-red-700">*</span>
              </label>
              <MunicipioSelect
                value={form.municipio}
                error={errors.municipio}
                onChange={(municipio) => {
                  setForm((f) => ({ ...f, municipio }))
                  if (errors.municipio) setErrors((er) => ({ ...er, municipio: '' }))
                }}
              />
              <FieldMessage error={errors.municipio} />
            </div>

            <div className="sm:col-span-2">
              <label className="field-label">
                Dirección <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                name="direccion"
                value={form.direccion}
                onChange={handleChange}
                placeholder="Calle, carrera, barrio..."
                className={fieldErrorCls(!!errors.direccion)}
              />
              <FieldMessage error={errors.direccion} />
            </div>

            <div className="sm:col-span-2">
              <label className="field-label">Ubicación en el mapa</label>
              <MapPicker
                municipio={form.municipio}
                direccion={form.direccion}
                latitud={form.latitud}
                longitud={form.longitud}
                onDireccionChange={(direccion) => setForm((f) => ({ ...f, direccion }))}
                onCoordsChange={(latitud, longitud) => setForm((f) => ({ ...f, latitud, longitud }))}
              />
            </div>

            <div>
              <label className="field-label">
                Persona de contacto <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                name="persona_contacto"
                value={form.persona_contacto}
                onChange={handleChange}
                placeholder="Nombre completo"
                className={fieldErrorCls(!!errors.persona_contacto)}
              />
              <FieldMessage error={errors.persona_contacto} />
            </div>

            <div>
              <label className="field-label">
                Celular <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                name="celular"
                value={form.celular}
                onChange={handleChange}
                placeholder="3001234567"
                className={fieldErrorCls(!!errors.celular)}
              />
              <FieldMessage error={errors.celular} />
            </div>

            <div className="sm:col-span-2">
              <label className="field-label">Observación</label>
              <textarea
                name="observacion"
                value={form.observacion}
                onChange={handleChange}
                rows={2}
                placeholder="Opcional"
                className="field-input resize-none"
              />
            </div>
          </div>

          <div className="border border-ink-200 rounded-md bg-primary-50/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-ink-800">Sucursales</p>
                <p className="text-xs text-ink-500">Puedes agregar sedes en el mismo municipio o en otros del Tolima.</p>
              </div>
              <button
                type="button"
                onClick={() => setSucursales((lista) => [...lista, { ...SUCURSAL_VACIA }])}
                className="btn-outline btn-sm"
              >
                Crear sucursal
              </button>
            </div>

            {sucursales.length === 0 ? (
              <p className="text-xs text-ink-400">Aún no hay sucursales en este registro. La sede principal queda con los datos de arriba.</p>
            ) : sucursales.map((item, idx) => (
              <div key={idx} className="bg-white border border-ink-200 rounded-md p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Sucursal {idx + 1}</p>
                  <button
                    type="button"
                    onClick={() => setSucursales((lista) => lista.filter((_, i) => i !== idx))}
                    className="text-xs text-red-700 hover:underline"
                  >
                    Quitar
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="field-label">Dirección <span className="text-red-700">*</span></label>
                    <input
                      type="text"
                      value={item.direccion}
                      onChange={(e) => setSucursal(idx, 'direccion', e.target.value)}
                      className={fieldErrorCls(!!errors[`suc_${idx}_direccion`])}
                    />
                    <FieldMessage error={errors[`suc_${idx}_direccion`]} />
                  </div>
                  <div>
                    <label className="field-label">Municipio <span className="text-red-700">*</span></label>
                    <MunicipioSelect
                      value={item.municipio}
                      error={errors[`suc_${idx}_municipio`]}
                      onChange={(municipio) => setSucursal(idx, 'municipio', municipio)}
                    />
                    <FieldMessage error={errors[`suc_${idx}_municipio`]} />
                  </div>
                  <div>
                    <label className="field-label">Celular <span className="text-red-700">*</span></label>
                    <input
                      type="text"
                      value={item.celular}
                      onChange={(e) => setSucursal(idx, 'celular', e.target.value)}
                      className={fieldErrorCls(!!errors[`suc_${idx}_celular`])}
                    />
                    <FieldMessage error={errors[`suc_${idx}_celular`]} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="field-label">Persona de contacto <span className="text-red-700">*</span></label>
                    <input
                      type="text"
                      value={item.persona_contacto}
                      onChange={(e) => setSucursal(idx, 'persona_contacto', e.target.value)}
                      className={fieldErrorCls(!!errors[`suc_${idx}_persona_contacto`])}
                    />
                    <FieldMessage error={errors[`suc_${idx}_persona_contacto`]} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="field-label">Ubicación en el mapa</label>
                    <MapPicker
                      municipio={item.municipio}
                      direccion={item.direccion}
                      latitud={item.latitud}
                      longitud={item.longitud}
                      onDireccionChange={(direccion) => setSucursal(idx, 'direccion', direccion)}
                      onCoordsChange={(latitud, longitud) => {
                        setSucursales((lista) => lista.map((s, i) => (i === idx ? { ...s, latitud, longitud } : s)))
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={requestClose} className={BTN_CANCEL}>
              Cancelar
            </button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? (
                <ComfenalcoLoader size="sm" tone="onPrimary" />
              ) : (
                editando ? 'Guardar cambios' : 'Registrar'
              )}
            </button>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
