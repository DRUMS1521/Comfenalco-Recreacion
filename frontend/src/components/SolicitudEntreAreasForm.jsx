import TimePicker from './TimePicker'
import MunicipioSelect from './MunicipioSelect'
import { opcionesTipoServicio } from '../comercial/constants'
import { TIPOS_PUBLICO_ENTRE_AREAS } from '../utils/entreAreas'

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

export default function SolicitudEntreAreasForm({
  form,
  errors,
  today,
  inputCls,
  onChange,
  onCiudad,
  onHoraInicio,
  onHoraFin,
}) {
  return (
    <div className="grid min-w-0 max-w-full grid-cols-1 sm:grid-cols-2 gap-4" data-testid="form-entre-areas">
      <Field label="Fecha" required error={errors.fecha_evento}>
        <input
          type="date"
          name="fecha_evento"
          value={form.fecha_evento}
          onChange={onChange}
          min={today}
          className={inputCls('fecha_evento')}
        />
      </Field>
      <Field label="Número de recreadores solicitados" required error={errors.cantidad_recreadores}>
        <input
          type="number"
          name="cantidad_recreadores"
          value={form.cantidad_recreadores}
          onChange={onChange}
          min="1"
          placeholder="Ej: 2"
          className={inputCls('cantidad_recreadores')}
        />
      </Field>
      <Field label="Hora inicio" required error={errors.hora_inicio}>
        <TimePicker value={form.hora_inicio} hasError={!!errors.hora_inicio} onChange={onHoraInicio} />
      </Field>
      <Field label="Hora fin" required error={errors.hora_fin}>
        <TimePicker value={form.hora_fin} hasError={!!errors.hora_fin} onChange={onHoraFin} />
      </Field>
      <Field label="Ciudad / municipio" required error={errors.ciudad}>
        <MunicipioSelect
          value={form.ciudad}
          error={errors.ciudad}
          name="ciudad"
          onChange={onCiudad}
        />
      </Field>
      <Field label="Lugar / escenario" required error={errors.direccion}>
        <input
          type="text"
          name="direccion"
          value={form.direccion}
          onChange={onChange}
          placeholder="Parque Deportivo, Coliseo, Piscina..."
          className={inputCls('direccion')}
        />
      </Field>
      <Field label="Tipo de evento / actividad" required error={errors.tipo_servicio}>
        <select
          name="tipo_servicio"
          data-testid="tipo-actividad-entre-areas"
          value={form.tipo_servicio}
          onChange={onChange}
          className={inputCls('tipo_servicio')}
        >
          <option value="">Seleccionar...</option>
          {opcionesTipoServicio(form.tipo_servicio).map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </Field>
      <Field label="Tipo de público" required error={errors.tipo_publico}>
        <select
          name="tipo_publico"
          data-testid="tipo-publico-entre-areas"
          value={form.tipo_publico}
          onChange={onChange}
          className={inputCls('tipo_publico')}
        >
          <option value="">Seleccionar...</option>
          {TIPOS_PUBLICO_ENTRE_AREAS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </Field>
      <Field label="Asistentes aprox." error={errors.asistentes_aprox}>
        <input
          type="number"
          name="asistentes_aprox"
          value={form.asistentes_aprox}
          onChange={onChange}
          min="0"
          placeholder="Opcional"
          className={inputCls('asistentes_aprox')}
        />
      </Field>
      <Field label="Contacto en sitio" required error={errors.contacto}>
        <input
          type="text"
          name="contacto"
          value={form.contacto}
          onChange={onChange}
          placeholder="Nombre de quien recibe en el lugar"
          className={inputCls('contacto')}
        />
      </Field>
      <Field label="Teléfono de contacto" required error={errors.telefono_email}>
        <input
          type="text"
          name="telefono_email"
          value={form.telefono_email}
          onChange={onChange}
          placeholder="3XX XXX XXXX"
          className={inputCls('telefono_email')}
        />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Observaciones" error={errors.observaciones}>
          <textarea
            name="observaciones"
            value={form.observaciones}
            onChange={onChange}
            rows={3}
            placeholder="Requerimientos especiales, materiales, acceso..."
            className="field-input resize-none"
          />
        </Field>
      </div>
    </div>
  )
}
