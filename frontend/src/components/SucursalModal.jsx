import { useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { validarCelular } from '../utils/celular'
import { esMunicipioTolima } from '../data/municipiosTolima'
import FieldMessage, { fieldErrorCls } from './ui/FieldMessage'
import MunicipioSelect from './MunicipioSelect'
import MapPicker from './MapPickerLazy'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'

export default function SucursalModal({ empresa, sucursal = null, onClose, onSuccess }) {
  const editando = Boolean(sucursal?.id)
  const [form, setForm] = useState({
    direccion: sucursal?.direccion || '',
    municipio: sucursal?.municipio || '',
    persona_contacto: sucursal?.persona_contacto || '',
    celular: sucursal?.celular || '',
    latitud: sucursal?.latitud ?? null,
    longitud: sucursal?.longitud ?? null,
  })
  const [initialForm] = useState(() => ({
    direccion: sucursal?.direccion || '',
    municipio: sucursal?.municipio || '',
    persona_contacto: sucursal?.persona_contacto || '',
    celular: sucursal?.celular || '',
    latitud: sucursal?.latitud ?? null,
    longitud: sucursal?.longitud ?? null,
  }))
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const isDirty = isFormDirty(form, initialForm)

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
    if (errors[name]) setErrors((er) => ({ ...er, [name]: '' }))
  }

  const validate = () => {
    const e = {}
    if (!form.direccion.trim()) e.direccion = 'Indica la dirección de la sucursal'
    if (!form.municipio) e.municipio = 'Selecciona un municipio del Tolima'
    else if (!esMunicipioTolima(form.municipio)) e.municipio = 'El municipio debe ser uno de los 47 del Tolima'
    if (!form.persona_contacto.trim()) e.persona_contacto = 'Indica la persona de contacto de la sucursal'
    const cel = validarCelular(form.celular)
    if (cel) e.celular = cel
    return e
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setLoading(true)
    try {
      const payload = {
        direccion: form.direccion.trim(),
        municipio: form.municipio,
        persona_contacto: form.persona_contacto.trim(),
        celular: form.celular.trim(),
        latitud: form.latitud,
        longitud: form.longitud,
      }
      if (editando) {
        await api.put(`/empresas/${empresa.id}/sucursales/${sucursal.id}`, payload)
        notify.success('Sucursal actualizada')
      } else {
        await api.post(`/empresas/${empresa.id}/sucursales`, payload)
        notify.success('Sucursal creada')
      }
      onSuccess()
      onClose()
    } catch (err) {
      notify.apiError(err, editando ? 'No se pudo actualizar la sucursal' : 'No se pudo crear la sucursal')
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
      <div className="modal-panel bg-white rounded-md border border-ink-200 w-full max-w-xl max-h-[90dvh] overflow-hidden flex flex-col">
        <div className="bg-ink-900 border-b-2 border-[#16A34A] px-5 py-4 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2 className="text-white font-bold text-base leading-tight">
              {editando ? 'Editar sucursal' : 'Crear sucursal'}
            </h2>
            <p className="text-ink-300 text-xs truncate">{empresa?.nombre}</p>
          </div>
          <button onClick={requestClose} className="text-ink-300 hover:text-white transition-colors p-1 rounded-md hover:bg-white/10">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden" noValidate>
          <div className="flex-1 min-h-0 px-5 py-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div>
            <label className="field-label">Dirección <span className="text-red-700">*</span></label>
            <input
              type="text"
              name="direccion"
              value={form.direccion}
              onChange={handleChange}
              className={fieldErrorCls(!!errors.direccion)}
            />
            <FieldMessage error={errors.direccion} />
          </div>
          <div>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="field-label">Municipio <span className="text-red-700">*</span></label>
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
            <div>
              <label className="field-label">Celular <span className="text-red-700">*</span></label>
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
              <label className="field-label">Persona de contacto <span className="text-red-700">*</span></label>
              <input
                type="text"
                name="persona_contacto"
                value={form.persona_contacto}
                onChange={handleChange}
                className={fieldErrorCls(!!errors.persona_contacto)}
              />
              <FieldMessage error={errors.persona_contacto} />
            </div>
          </div>
          </div>
          <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
              <button type="submit" disabled={loading} className="btn-primary">
                {loading ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear sucursal'}
              </button>
            </div>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
