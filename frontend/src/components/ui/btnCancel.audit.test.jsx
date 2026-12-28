import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BTN_CANCEL, esEtiquetaCancelar } from './btnCancel'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const archivosModal = [
  'components/SolicitudModal.jsx',
  'components/EmpresaModal.jsx',
  'components/UserModal.jsx',
  'components/SucursalModal.jsx',
  'components/PasswordModal.jsx',
  'components/CambiarMiClaveModal.jsx',
  'components/FinalizarModal.jsx',
  'components/HoraExtraManualModal.jsx',
  'components/EstadoModal.jsx',
  'components/McpAdminView.jsx',
  'components/CotizacionesHub.jsx',
  'components/CotizacionesView.jsx',
  'components/CotizadorTurismoView.jsx',
  'components/historial/CalendarioRangoPopover.jsx',
  'comercial/CancelarModal.jsx',
  'comercial/ReprogramarModal.jsx',
  'comercial/ui.jsx',
  'components/ui/ConfirmModal.jsx',
]

describe('auditoría de botones Cancelar en modales', () => {
  it('reconoce las etiquetas de cancelación y deja fuera las acciones seguras', () => {
    expect(esEtiquetaCancelar('Cancelar')).toBe(true)
    expect(esEtiquetaCancelar('Sí, cancelar')).toBe(true)
    expect(esEtiquetaCancelar('Confirmar cancelación')).toBe(true)
    expect(esEtiquetaCancelar('Cancelar solicitud')).toBe(true)
    expect(esEtiquetaCancelar('Seguir editando')).toBe(false)
    expect(esEtiquetaCancelar('Volver')).toBe(false)
    expect(esEtiquetaCancelar('Cerrar')).toBe(false)
    expect(BTN_CANCEL).toContain('bg-[#DC2626]')
    expect(BTN_CANCEL).toContain('text-white')
    expect(BTN_CANCEL).not.toContain('bg-white')
  })

  it('usa el estilo rojo compartido en los modales auditados', () => {
    for (const relativo of archivosModal) {
      const contenido = fs.readFileSync(path.join(raiz, relativo), 'utf8')
      expect(contenido, relativo).toMatch(/BTN_CANCEL/)
      expect(contenido, relativo).not.toMatch(/className="btn-secondary"[^>]*>\s*Cancelar/)
    }
  })
})
