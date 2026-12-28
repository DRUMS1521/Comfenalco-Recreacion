import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  clasificarTarjetaCalendario,
  esActividadInternaCalendario,
  resumenPeriodoCalendario,
  textoResumenPeriodo,
  aparienciaTarjetaCalendario,
} from './calendarioSemantico.js'

describe('clasificación semántica de tarjetas del calendario', () => {
  it('respeta la prioridad Permiso > Turismo > Viaje > Interna > Sin recreador > Programada', () => {
    assert.equal(clasificarTarjetaCalendario({
      origen_calendario: 'permiso',
      empresa: 'Comfenalco Tolima - Turismo',
      ciudad: 'Melgar',
      interno: true,
      estado: 'pendiente',
    }), 'permiso')

    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Comfenalco Tolima - Turismo',
      ciudad: 'Melgar',
      interno: true,
      estado: 'pendiente',
    }), 'turismo')

    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Banco Agrario',
      ciudad: 'Melgar',
      tipo_servicio: 'Pausa Activa',
      interno: true,
      recreador_id: 4,
    }), 'municipio')

    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Descanso otorgado',
      ciudad: 'Ibagué',
      tipo_servicio: 'Actividad interna',
      estado: 'programado',
    }), 'interna')

    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Clínica Tolima',
      ciudad: 'Ibagué',
      tipo_servicio: 'Pausa Activa',
      estado: 'pendiente',
    }), 'sin_recreador')

    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Caja Honor Tolima',
      ciudad: 'Ibagué',
      tipo_servicio: 'Cardio Rumba',
      estado: 'programado',
      recreadores_asignados: [{ id: 4, full_name: 'Gabriel Vaquiro' }],
    }), 'programada')
  })

  it('detecta internas, descansos, oficina y cumpleaños sin pisar el origen especial', () => {
    assert.equal(esActividadInternaCalendario({ interno: true }), true)
    assert.equal(esActividadInternaCalendario({ categoria_origen: 'administrativo' }), true)
    assert.equal(esActividadInternaCalendario({ tipo_servicio: 'Tarea administrativa' }), true)
    assert.equal(esActividadInternaCalendario({ empresa: 'Apoyo Oficina De 7:30 Am' }), true)
    assert.equal(esActividadInternaCalendario({ empresa: 'Cumpleaños 🥳' }), true)
    assert.equal(esActividadInternaCalendario({
      empresa: 'Banco Agrario',
      tipo_servicio: 'Pausa Activa',
    }), false)
    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Permiso',
      tipo_servicio: 'Permiso',
      observaciones: 'PERMISO PERSONAL',
      interno: true,
      ciudad: 'Ibagué',
    }), 'permiso')
  })

  it('marca sin recreador si falta asignación o el estado sigue pendiente', () => {
    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Postobón',
      ciudad: 'Ibagué',
      tipo_servicio: 'Pausa Activa',
      estado: 'programado',
      recreadores_asignados: [],
    }), 'sin_recreador')
    assert.equal(clasificarTarjetaCalendario({
      empresa: 'Alpina S.A.',
      ciudad: 'Ibagué',
      estado: 'pendiente_gestor',
      recreador_id: 8,
    }), 'sin_recreador')
  })

  it('nunca deja una tarjeta de empresa en blanco sobre blanco', () => {
    const programada = aparienciaTarjetaCalendario({
      empresa: 'Caja Honor',
      ciudad: 'Ibagué',
      estado: 'programado',
      recreador_id: 4,
    })
    const pendiente = aparienciaTarjetaCalendario({
      empresa: 'Clínica Tolima',
      ciudad: 'Ibagué',
      estado: 'pendiente',
    })
    const interna = aparienciaTarjetaCalendario({
      empresa: 'CRU',
      ciudad: 'Ibagué',
      interno: true,
      estado: 'programado',
    })
    assert.match(programada.className, /cal-tarjeta--programada/)
    assert.match(pendiente.className, /cal-tarjeta--sin_recreador/)
    assert.equal(pendiente.mostrarPillSinRecreador, true)
    assert.match(interna.className, /cal-tarjeta--interna/)
    assert.equal(programada.textoClaro, false)
  })
})

describe('conteo del resumen del período', () => {
  it('cuenta actividades, programadas, sin recreador y viajes/turismo en vivo', () => {
    const eventos = [
      {
        empresa: 'Caja Honor',
        ciudad: 'Ibagué',
        estado: 'programado',
        recreador_id: 4,
      },
      {
        empresa: 'Industrias Tec',
        ciudad: 'Ibagué',
        estado: 'programado',
        recreadores_asignados: [{ id: 4, full_name: 'Gabriel Vaquiro' }],
      },
      {
        empresa: 'Clínica Tolima',
        ciudad: 'Ibagué',
        estado: 'pendiente',
      },
      {
        empresa: 'Banco Agrario',
        ciudad: 'Melgar',
        tipo_servicio: 'Pausa Activa',
        estado: 'programado',
        recreador_id: 5,
      },
      {
        empresa: 'Comfenalco Tolima - Turismo',
        ciudad: 'Ibagué',
        estado: 'programado',
        recreador_id: 6,
      },
    ]
    const resumen = resumenPeriodoCalendario(eventos)
    assert.deepEqual(resumen, {
      actividades: 5,
      programadas: 2,
      sinRecreador: 1,
      viajesTurismo: 2,
    })
    assert.equal(
      textoResumenPeriodo(resumen),
      '5 actividades · 2 programadas · 1 sin recreador · 2 viajes/turismo',
    )
  })

  it('devuelve ceros cuando el período no tiene eventos visibles', () => {
    assert.deepEqual(resumenPeriodoCalendario([]), {
      actividades: 0,
      programadas: 0,
      sinRecreador: 0,
      viajesTurismo: 0,
    })
    assert.equal(
      textoResumenPeriodo(resumenPeriodoCalendario([])),
      '0 actividades · 0 programadas · 0 sin recreador · 0 viajes/turismo',
    )
  })
})
