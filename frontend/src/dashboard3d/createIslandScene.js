import * as THREE from 'three'
import { COLORES } from './constants'
import { acotarPixelRatio } from './webgl'

function mat(color, extras = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: extras.roughness ?? 0.55,
    metalness: extras.metalness ?? 0.08,
    emissive: extras.emissive || '#000000',
    emissiveIntensity: extras.emissiveIntensity ?? 0,
    transparent: extras.transparent || false,
    opacity: extras.opacity ?? 1,
  })
}

function addMesh(parent, geometry, material, position, extras = {}) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(position[0], position[1], position[2])
  if (extras.rotation) mesh.rotation.set(extras.rotation[0], extras.rotation[1], extras.rotation[2])
  if (extras.scale) mesh.scale.set(extras.scale[0], extras.scale[1], extras.scale[2])
  mesh.castShadow = extras.castShadow !== false
  mesh.receiveShadow = extras.receiveShadow !== false
  if (extras.nodeId) mesh.userData.nodeId = extras.nodeId
  parent.add(mesh)
  return mesh
}

function marcarNodo(object, nodeId) {
  object.userData.nodeId = nodeId
  object.traverse((hijo) => {
    hijo.userData.nodeId = nodeId
  })
}

function crearArbol(x, z, escala = 1) {
  const grupo = new THREE.Group()
  grupo.position.set(x, 0.18, z)
  addMesh(grupo, new THREE.CylinderGeometry(0.08 * escala, 0.11 * escala, 0.42 * escala, 8), mat('#8B5E3C'), [0, 0.22 * escala, 0])
  addMesh(grupo, new THREE.SphereGeometry(0.38 * escala, 12, 10), mat('#2F9E4A', { roughness: 0.7 }), [0, 0.62 * escala, 0])
  addMesh(grupo, new THREE.SphereGeometry(0.26 * escala, 10, 8), mat('#3CB35A', { roughness: 0.7 }), [0.16 * escala, 0.52 * escala, 0.08 * escala])
  return grupo
}

function crearPersona(chaleco = COLORES.verdeClaro) {
  const g = new THREE.Group()
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.1, 0.28, 8), mat('#1F2937'), [0, 0.16, 0])
  addMesh(g, new THREE.SphereGeometry(0.09, 10, 8), mat('#F1C7A1'), [0, 0.38, 0])
  addMesh(g, new THREE.BoxGeometry(0.22, 0.2, 0.12), mat(chaleco), [0, 0.22, 0])
  return g
}

function crearSobre(color) {
  const g = new THREE.Group()
  addMesh(g, new THREE.BoxGeometry(0.28, 0.04, 0.18), mat(color, { emissive: color, emissiveIntensity: 0.35 }), [0, 0, 0], { castShadow: false })
  return g
}

function crearEdificio(ancho, alto, fondo, color) {
  const g = new THREE.Group()
  addMesh(g, new THREE.BoxGeometry(ancho, alto, fondo), mat(color, { roughness: 0.45 }), [0, alto / 2, 0])
  addMesh(g, new THREE.BoxGeometry(ancho * 0.92, 0.08, fondo * 0.92), mat('#CBD5E1'), [0, alto + 0.02, 0])
  const ventanas = Math.max(2, Math.round(alto / 0.38))
  for (let i = 0; i < ventanas; i += 1) {
    addMesh(
      g,
      new THREE.BoxGeometry(ancho * 0.18, 0.14, 0.04),
      mat('#E0F2FE', { emissive: '#7DD3FC', emissiveIntensity: 0.25 }),
      [-ancho * 0.22, 0.28 + i * 0.32, fondo / 2 + 0.02],
      { castShadow: false },
    )
    addMesh(
      g,
      new THREE.BoxGeometry(ancho * 0.18, 0.14, 0.04),
      mat('#E0F2FE', { emissive: '#7DD3FC', emissiveIntensity: 0.25 }),
      [ancho * 0.22, 0.28 + i * 0.32, fondo / 2 + 0.02],
      { castShadow: false },
    )
  }
  return g
}

function crearPin() {
  const g = new THREE.Group()
  addMesh(g, new THREE.SphereGeometry(0.28, 16, 12), mat(COLORES.verdeClaro, { emissive: COLORES.verde, emissiveIntensity: 0.2 }), [0, 0.55, 0])
  addMesh(g, new THREE.ConeGeometry(0.16, 0.38, 12), mat(COLORES.verde), [0, 0.22, 0], { rotation: [Math.PI, 0, 0] })
  addMesh(g, new THREE.SphereGeometry(0.1, 10, 8), mat(COLORES.blanco), [0, 0.58, 0.18], { castShadow: false })
  return g
}

function crearVehiculo(color, largo = 0.9) {
  const g = new THREE.Group()
  addMesh(g, new THREE.BoxGeometry(largo, 0.28, 0.38), mat(color, { roughness: 0.4 }), [0, 0.24, 0])
  addMesh(g, new THREE.BoxGeometry(largo * 0.42, 0.2, 0.34), mat('#E0F2FE', { transparent: true, opacity: 0.85 }), [largo * 0.18, 0.42, 0])
  const rueda = new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10)
  const matRueda = mat('#111827')
  ;[-largo * 0.28, largo * 0.28].forEach((x) => {
    addMesh(g, rueda, matRueda, [x, 0.1, 0.2], { rotation: [Math.PI / 2, 0, 0] })
    addMesh(g, rueda, matRueda, [x, 0.1, -0.2], { rotation: [Math.PI / 2, 0, 0] })
  })
  return g
}

function crearTotem(tituloColor = COLORES.verde) {
  const g = new THREE.Group()
  addMesh(g, new THREE.BoxGeometry(0.72, 1.7, 0.18), mat(tituloColor), [0, 0.95, 0])
  addMesh(g, new THREE.BoxGeometry(0.58, 1.15, 0.04), mat('#052E16', { emissive: '#14532D', emissiveIntensity: 0.35 }), [0, 1.05, 0.1], { castShadow: false })
  addMesh(g, new THREE.CylinderGeometry(0.16, 0.2, 0.18, 10), mat('#D6D3D1'), [0.42, 0.12, 0.18])
  addMesh(g, new THREE.SphereGeometry(0.16, 10, 8), mat('#22C55E'), [0.42, 0.32, 0.18])
  return g
}

function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    const material = obj.material
    if (Array.isArray(material)) material.forEach((m) => m.dispose?.())
    else material?.dispose?.()
  })
}

export function createIslandScene(canvas, opciones = {}) {
  const onSelect = opciones.onSelect || (() => {})
  const onContextLost = opciones.onContextLost || (() => {})
  const onLabels = opciones.onLabels || (() => {})

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  renderer.setClearColor(COLORES.fondo, 1)
  renderer.setPixelRatio(acotarPixelRatio())
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(COLORES.fondo)
  scene.fog = new THREE.Fog(COLORES.fondo, 28, 46)

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80)
  const estadoCamara = { theta: 0.78, phi: 0.92, radio: 18.5, target: new THREE.Vector3(0, 0.6, 0.2) }

  const hemi = new THREE.HemisphereLight('#FFFFFF', '#C5D0C8', 1.05)
  scene.add(hemi)
  const sol = new THREE.DirectionalLight('#FFF7E8', 1.15)
  sol.position.set(8, 14, 6)
  sol.castShadow = true
  sol.shadow.mapSize.set(1024, 1024)
  sol.shadow.camera.near = 1
  sol.shadow.camera.far = 40
  sol.shadow.camera.left = -14
  sol.shadow.camera.right = 14
  sol.shadow.camera.top = 14
  sol.shadow.camera.bottom = -14
  scene.add(sol)
  scene.add(new THREE.AmbientLight('#FFFFFF', 0.28))

  const mundo = new THREE.Group()
  scene.add(mundo)

  addMesh(mundo, new THREE.CylinderGeometry(8.6, 9.1, 0.55, 48), mat(COLORES.piedraBorde, { roughness: 0.8 }), [0, -0.28, 0])
  addMesh(mundo, new THREE.CylinderGeometry(8.15, 8.45, 0.42, 48), mat(COLORES.piedra, { roughness: 0.75 }), [0, 0.02, 0])
  addMesh(mundo, new THREE.CylinderGeometry(7.55, 7.7, 0.16, 48), mat(COLORES.cesped, { roughness: 0.85 }), [0, 0.28, 0])
  addMesh(mundo, new THREE.TorusGeometry(7.7, 0.18, 10, 48), mat(COLORES.verde, { roughness: 0.7 }), [0, 0.22, 0], { rotation: [Math.PI / 2, 0, 0] })

  const posicionesArbol = [
    [-6.4, -3.8, 1.1], [-6.8, 1.2, 0.9], [-5.6, 4.6, 1], [6.5, -3.4, 1.05],
    [6.7, 1.6, 0.95], [5.4, 4.8, 1.1], [-2.2, -6.2, 0.85], [2.4, -6.3, 0.9],
    [-7.1, -0.8, 0.8], [7.2, -0.4, 0.85], [0.2, 6.5, 0.8],
  ]
  posicionesArbol.forEach(([x, z, s]) => mundo.add(crearArbol(x, z, s)))

  const nodos = {}
  const anclas = {}

  // 1. Carpa comercial
  const carpa = new THREE.Group()
  carpa.position.set(-5.1, 0.32, -2.3)
  addMesh(carpa, new THREE.CylinderGeometry(1.35, 1.45, 0.12, 6), mat(COLORES.blanco), [0, 0.06, 0])
  addMesh(carpa, new THREE.ConeGeometry(1.45, 1.15, 6), mat(COLORES.verde), [0, 0.7, 0])
  addMesh(carpa, new THREE.BoxGeometry(0.7, 0.7, 0.08), mat('#14532D'), [0, 0.4, 1.15])
  const bandera = addMesh(carpa, new THREE.BoxGeometry(0.06, 1.5, 0.55), mat(COLORES.verdeClaro), [-1.55, 0.95, 0.2])
  addMesh(carpa, new THREE.CylinderGeometry(0.03, 0.03, 1.7, 8), mat('#E5E7EB'), [-1.55, 0.9, -0.1])
  const personaCarpa = crearPersona()
  personaCarpa.position.set(0.15, 0.12, 0.7)
  carpa.add(personaCarpa)
  marcarNodo(carpa, 'carpa')
  mundo.add(carpa)
  nodos.carpa = carpa
  anclas.carpa = new THREE.Vector3(-5.1, 2.1, -2.3)

  // 2. Torre de control
  const torre = new THREE.Group()
  torre.position.set(0, 0.32, -1.5)
  addMesh(torre, new THREE.CylinderGeometry(1.55, 1.7, 0.28, 24), mat(COLORES.verde), [0, 0.14, 0])
  addMesh(torre, new THREE.CylinderGeometry(1.35, 1.45, 2.3, 24), mat(COLORES.blanco), [0, 1.4, 0])
  addMesh(torre, new THREE.CylinderGeometry(1.42, 1.42, 0.9, 24), mat('#D1FAE5', { transparent: true, opacity: 0.55, roughness: 0.2 }), [0, 1.7, 0], { castShadow: false })
  addMesh(torre, new THREE.CylinderGeometry(1.5, 1.5, 0.18, 24), mat(COLORES.verde), [0, 2.62, 0])
  const radar = new THREE.Group()
  radar.position.set(0, 2.85, 0)
  addMesh(radar, new THREE.CylinderGeometry(0.08, 0.08, 0.35, 8), mat('#94A3B8'), [0, 0.1, 0])
  addMesh(radar, new THREE.TorusGeometry(0.42, 0.05, 8, 20), mat(COLORES.dorado), [0, 0.28, 0], { rotation: [Math.PI / 2.4, 0, 0] })
  torre.add(radar)
  const baliza = addMesh(torre, new THREE.SphereGeometry(0.12, 12, 10), mat(COLORES.alerta, { emissive: COLORES.alerta, emissiveIntensity: 0.2 }), [0.55, 2.95, 0])
  marcarNodo(torre, 'torre')
  mundo.add(torre)
  nodos.torre = torre
  anclas.torre = new THREE.Vector3(0, 3.6, -1.5)

  // 3. Estación de salida
  const estacion = new THREE.Group()
  estacion.position.set(-4.5, 0.32, 3.15)
  addMesh(estacion, new THREE.CylinderGeometry(1.55, 1.65, 0.16, 24), mat(COLORES.blanco), [0, 0.08, 0])
  addMesh(estacion, new THREE.TorusGeometry(1.15, 0.08, 8, 24, Math.PI), mat(COLORES.verde), [0, 1.15, 0], { rotation: [0, 0, 0] })
  addMesh(estacion, new THREE.BoxGeometry(0.12, 1.15, 0.12), mat(COLORES.verde), [-1.15, 0.6, 0])
  addMesh(estacion, new THREE.BoxGeometry(0.12, 1.15, 0.12), mat(COLORES.verde), [1.15, 0.6, 0])
  addMesh(estacion, new THREE.BoxGeometry(2.5, 0.28, 0.18), mat(COLORES.verde), [0, 1.22, 0])
  for (let i = 0; i < 4; i += 1) {
    const p = crearPersona()
    p.position.set(-0.7 + i * 0.45, 0.16, 0.15)
    estacion.add(p)
  }
  marcarNodo(estacion, 'estacion')
  mundo.add(estacion)
  nodos.estacion = estacion
  anclas.estacion = new THREE.Vector3(-4.5, 2.2, 3.15)

  // 4. Sedes
  const sedesGrupo = new THREE.Group()
  sedesGrupo.position.set(0.4, 0.32, 3.35)
  marcarNodo(sedesGrupo, 'sedes')
  mundo.add(sedesGrupo)
  nodos.sedes = sedesGrupo
  anclas.sedes = new THREE.Vector3(0.4, 2.8, 3.35)

  // 5. Ruta
  const ruta = new THREE.Group()
  const curva = new THREE.CatmullRomCurve3([
    new THREE.Vector3(3.2, 0.38, -4.6),
    new THREE.Vector3(6.3, 0.38, -2.2),
    new THREE.Vector3(6.6, 0.38, 1.4),
    new THREE.Vector3(4.4, 0.38, 4.6),
    new THREE.Vector3(1.6, 0.38, 5.8),
  ])
  const puntos = curva.getPoints(60)
  for (let i = 0; i < puntos.length - 1; i += 1) {
    const a = puntos[i]
    const b = puntos[i + 1]
    const dir = new THREE.Vector3().subVectors(b, a)
    const largo = dir.length()
    const tramo = addMesh(ruta, new THREE.BoxGeometry(0.55, 0.05, largo), mat('#6B7280', { roughness: 0.9 }), [
      (a.x + b.x) / 2, 0.36, (a.z + b.z) / 2,
    ], { castShadow: false })
    tramo.lookAt(b.x, 0.36, b.z)
  }
  const van = crearVehiculo(COLORES.teal, 0.85)
  const bus = crearVehiculo(COLORES.coral, 1.15)
  ruta.add(van)
  ruta.add(bus)
  marcarNodo(ruta, 'ruta')
  mundo.add(ruta)
  nodos.ruta = ruta
  anclas.ruta = new THREE.Vector3(6.2, 1.6, 0.4)

  // 6. Tótems
  const totemCal = crearTotem(COLORES.verdeClaro)
  totemCal.position.set(4.15, 0.32, -3.15)
  marcarNodo(totemCal, 'totem-calendario')
  mundo.add(totemCal)
  nodos['totem-calendario'] = totemCal
  anclas['totem-calendario'] = new THREE.Vector3(4.15, 2.5, -3.15)

  const totemStats = crearTotem(COLORES.verdeClaro)
  totemStats.position.set(5.15, 0.32, -2.55)
  marcarNodo(totemStats, 'totem-estadisticas')
  mundo.add(totemStats)
  nodos['totem-estadisticas'] = totemStats
  anclas['totem-estadisticas'] = new THREE.Vector3(5.15, 2.5, -2.55)

  const totemCot = crearTotem(COLORES.verdeClaro)
  totemCot.position.set(6.05, 0.32, -1.85)
  marcarNodo(totemCot, 'totem-cotizaciones')
  mundo.add(totemCot)
  nodos['totem-cotizaciones'] = totemCot
  anclas['totem-cotizaciones'] = new THREE.Vector3(6.05, 2.5, -1.85)

  const sobreIda = crearSobre(COLORES.dorado)
  const sobreVuelta = crearSobre(COLORES.doradoOscuro)
  mundo.add(sobreIda)
  mundo.add(sobreVuelta)

  let datos = opciones.datos || {}
  let disposed = false
  let frame = 0
  let t0 = performance.now()
  let pointer = { down: false, x: 0, y: 0, dragged: false }
  const raycaster = new THREE.Raycaster()
  const mouse = new THREE.Vector2()

  function reconstruirSedes(payload) {
    while (sedesGrupo.children.length) {
      const hijo = sedesGrupo.children[0]
      sedesGrupo.remove(hijo)
      disposeObject(hijo)
    }
    const sedes = (payload.sedes_destacadas || []).slice(0, 4)
    const n = Math.max(sedes.length, 1)
    sedes.forEach((sede, i) => {
      const edificio = crearEdificio(0.85, 1.15 + (i % 3) * 0.25, 0.75, i % 2 ? '#E2E8F0' : '#F8FAFC')
      const x = (i - (n - 1) / 2) * 1.15
      edificio.position.set(x, 0, 0)
      const pin = crearPin()
      pin.position.set(x, 1.55 + (i % 3) * 0.25, 0)
      pin.userData.float = true
      sedesGrupo.add(edificio)
      sedesGrupo.add(pin)
      const rec = crearPersona()
      rec.position.set(x + 0.45, 0.02, 0.7)
      sedesGrupo.add(rec)
      if (sede.alerta_sin_recreador) {
        const alerta = addMesh(
          sedesGrupo,
          new THREE.SphereGeometry(0.1, 10, 8),
          mat(COLORES.alerta, { emissive: COLORES.alerta, emissiveIntensity: 0.8 }),
          [x, 2.35, 0],
        )
        alerta.userData.pulse = true
      }
    })
    if (!sedes.length) {
      const edificio = crearEdificio(0.9, 1.2, 0.8, '#F8FAFC')
      sedesGrupo.add(edificio)
      const pin = crearPin()
      pin.position.set(0, 1.7, 0)
      sedesGrupo.add(pin)
    }
    if ((payload.sedes_restantes_count || 0) > 0) {
      const cluster = crearPin()
      cluster.position.set(2.3, 1.4, 0.4)
      cluster.userData.clusterPin = true
      marcarNodo(cluster, 'cluster')
      cluster.traverse((obj) => { obj.userData.clusterPin = true })
      sedesGrupo.add(cluster)
    }
    marcarNodo(sedesGrupo, 'sedes')
    sedesGrupo.traverse((obj) => {
      if (obj.userData?.clusterPin) {
        obj.userData.nodeId = 'cluster'
      }
    })
  }

  function aplicarDatos(payload = {}) {
    datos = payload || {}
    reconstruirSedes(datos)
    const alerta = (datos.alertas_urgentes || 0) > 0 || (datos.por_programar || 0) > 0
    baliza.material.emissiveIntensity = alerta ? 0.9 : 0.15
    sobreVuelta.visible = Boolean(datos.flujo_retorno)
  }

  function actualizarCamara() {
    const { theta, phi, radio, target } = estadoCamara
    camera.position.set(
      target.x + radio * Math.sin(phi) * Math.cos(theta),
      target.y + radio * Math.cos(phi),
      target.z + radio * Math.sin(phi) * Math.sin(theta),
    )
    camera.lookAt(target)
  }

  function resize() {
    const parent = canvas.parentElement || canvas
    const w = parent.clientWidth || 800
    const h = parent.clientHeight || 520
    renderer.setPixelRatio(acotarPixelRatio())
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(h, 1)
    camera.updateProjectionMatrix()
    if (w < 480) estadoCamara.radio = 24.5
    else if (w < 900) estadoCamara.radio = 21
    else estadoCamara.radio = 18.2
    actualizarCamara()
  }

  function proyectarEtiquetas() {
    const rect = canvas.getBoundingClientRect()
    const labels = Object.entries(anclas).map(([id, pos]) => {
      const v = pos.clone().project(camera)
      return {
        id,
        x: (v.x * 0.5 + 0.5) * rect.width,
        y: (-v.y * 0.5 + 0.5) * rect.height,
        visible: v.z < 1,
      }
    })
    const sedes = (datos.sedes_destacadas || []).slice(0, 4)
    sedes.forEach((sede, i) => {
      const local = new THREE.Vector3((i - (Math.max(sedes.length, 1) - 1) / 2) * 1.15, 2.5, 0)
      sedesGrupo.localToWorld(local)
      const v = local.project(camera)
      labels.push({
        id: `sede-${sede.solicitud_id}`,
        sede,
        x: (v.x * 0.5 + 0.5) * rect.width,
        y: (-v.y * 0.5 + 0.5) * rect.height,
        visible: v.z < 1,
      })
    })
    if ((datos.sedes_restantes_count || 0) > 0) {
      const local = new THREE.Vector3(2.3, 2.2, 0.4)
      sedesGrupo.localToWorld(local)
      const v = local.project(camera)
      labels.push({
        id: 'cluster',
        cluster: datos.sedes_restantes_count,
        x: (v.x * 0.5 + 0.5) * rect.width,
        y: (-v.y * 0.5 + 0.5) * rect.height,
        visible: v.z < 1,
      })
    }
    const vanPos = van.position.clone()
    ruta.localToWorld(vanPos)
    vanPos.y += 0.9
    const vanP = vanPos.project(camera)
    const rutaMun = (datos.rutas_activas || []).find((r) => r.tipo === 'municipio')
    labels.push({
      id: 'pin-van',
      texto: rutaMun?.destino || 'Municipios',
      x: (vanP.x * 0.5 + 0.5) * rect.width,
      y: (-vanP.y * 0.5 + 0.5) * rect.height,
      visible: vanP.z < 1,
    })
    const busPos = bus.position.clone()
    ruta.localToWorld(busPos)
    busPos.y += 0.95
    const busP = busPos.project(camera)
    const rutaTur = (datos.rutas_activas || []).find((r) => r.tipo === 'turismo')
    labels.push({
      id: 'pin-bus',
      texto: rutaTur?.destino || 'Turismo',
      x: (busP.x * 0.5 + 0.5) * rect.width,
      y: (-busP.y * 0.5 + 0.5) * rect.height,
      visible: busP.z < 1,
    })
    onLabels(labels)
  }

  function tick(now) {
    if (disposed) return
    frame = requestAnimationFrame(tick)
    try {
      animar(now)
    } catch {
      /* Un frame incompleto no debe tumbar la isla ni el panel. */
    }
  }

  function animar(now) {
    const t = (now - t0) / 1000
    radar.rotation.y = t * 1.4
    bandera.rotation.y = Math.sin(t * 3) * 0.25
    bandera.scale.x = 1 + Math.sin(t * 4) * 0.08
    const pulso = 0.55 + Math.sin(t * 6) * 0.45
    if (baliza.material.emissiveIntensity > 0.3) baliza.material.emissiveIntensity = pulso
    mundo.traverse((obj) => {
      if (obj.userData.pulse && obj.material) obj.material.emissiveIntensity = pulso
      if (obj.userData.float) obj.position.y += Math.sin(t * 2 + obj.id) * 0.0015
    })
    const ida = (t * 0.18) % 1
    sobreIda.position.lerpVectors(new THREE.Vector3(-4.2, 1.3, -1.8), new THREE.Vector3(-0.6, 2.2, -1.5), ida)
    sobreIda.rotation.y = t
    if (sobreVuelta.visible) {
      const vuelta = (t * 0.16 + 0.4) % 1
      sobreVuelta.position.lerpVectors(new THREE.Vector3(-0.4, 2.0, -1.2), new THREE.Vector3(-4.4, 1.2, -1.6), vuelta)
    }
    const uVan = (t * 0.04) % 1
    const uBus = (t * 0.03 + 0.45) % 1
    const pVan = curva.getPointAt(uVan)
    const pBus = curva.getPointAt(uBus)
    if (pVan) van.position.copy(pVan)
    if (pBus) bus.position.copy(pBus)
    const lookVan = curva.getPointAt((uVan + 0.02) % 1)
    const lookBus = curva.getPointAt((uBus + 0.02) % 1)
    if (lookVan) van.lookAt(lookVan)
    if (lookBus) bus.lookAt(lookBus)
    actualizarCamara()
    renderer.render(scene, camera)
    proyectarEtiquetas()
  }

  function nodoDesdeEvento(event) {
    const rect = canvas.getBoundingClientRect()
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(mouse, camera)
    const hits = raycaster.intersectObjects(mundo.children, true)
    for (const hit of hits) {
      let obj = hit.object
      while (obj) {
        if (obj.userData?.nodeId) return obj.userData.nodeId
        obj = obj.parent
      }
    }
    return null
  }

  function onPointerDown(event) {
    pointer = { down: true, x: event.clientX, y: event.clientY, dragged: false }
  }
  function onPointerMove(event) {
    if (!pointer.down) return
    const dx = event.clientX - pointer.x
    const dy = event.clientY - pointer.y
    if (Math.hypot(dx, dy) > 6) pointer.dragged = true
    if (pointer.dragged) {
      estadoCamara.theta -= dx * 0.005
      estadoCamara.phi = Math.min(1.25, Math.max(0.55, estadoCamara.phi + dy * 0.004))
      pointer.x = event.clientX
      pointer.y = event.clientY
    }
  }
  function onPointerUp(event) {
    if (!pointer.down) return
    const dragged = pointer.dragged
    pointer.down = false
    if (dragged) return
    const nodeId = nodoDesdeEvento(event)
    onSelect(nodeId)
  }
  function onWheel(event) {
    event.preventDefault()
    estadoCamara.radio = Math.min(26, Math.max(12, estadoCamara.radio + event.deltaY * 0.01))
  }
  function onLost(event) {
    event.preventDefault()
    onContextLost()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('webglcontextlost', onLost, false)
  window.addEventListener('resize', resize)

  aplicarDatos(datos)
  resize()
  actualizarCamara()
  frame = requestAnimationFrame(tick)

  return {
    setData: aplicarDatos,
    resize,
    pulseSobre() {
      sobreIda.scale.setScalar(1.4)
      setTimeout(() => sobreIda.scale.setScalar(1), 600)
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('webglcontextlost', onLost)
      window.removeEventListener('resize', resize)
      disposeObject(scene)
      renderer.dispose()
    },
  }
}
