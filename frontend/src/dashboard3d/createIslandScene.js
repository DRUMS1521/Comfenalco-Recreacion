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
  grupo.position.set(x, 0.22, z)
  addMesh(grupo, new THREE.CylinderGeometry(0.08 * escala, 0.11 * escala, 0.42 * escala, 8), mat('#8B5E3C'), [0, 0.22 * escala, 0])
  addMesh(grupo, new THREE.SphereGeometry(0.38 * escala, 12, 10), mat('#2F9E4A', { roughness: 0.7 }), [0, 0.62 * escala, 0])
  addMesh(grupo, new THREE.SphereGeometry(0.26 * escala, 10, 8), mat('#3CB35A', { roughness: 0.7 }), [0.16 * escala, 0.52 * escala, 0.08 * escala])
  return grupo
}

function crearPersona(chaleco = COLORES.verdeClaro) {
  const g = new THREE.Group()
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.1, 0.28, 8), mat('#1F2937'), [0, 0.16, 0])
  addMesh(g, new THREE.SphereGeometry(0.09, 10, 8), mat('#F1C7A1'), [0, 0.38, 0])
  addMesh(g, new THREE.BoxGeometry(0.24, 0.22, 0.13), mat(chaleco), [0, 0.22, 0])
  return g
}

function crearSobre(color) {
  const g = new THREE.Group()
  addMesh(g, new THREE.BoxGeometry(0.3, 0.05, 0.2), mat(color, { emissive: color, emissiveIntensity: 0.4 }), [0, 0, 0], { castShadow: false })
  return g
}

function crearEdificio(ancho, alto, fondo) {
  const g = new THREE.Group()
  addMesh(g, new THREE.BoxGeometry(ancho, alto, fondo), mat('#FFFFFF', { roughness: 0.42 }), [0, alto / 2, 0])
  addMesh(g, new THREE.BoxGeometry(ancho * 1.02, 0.08, fondo * 1.02), mat('#64748B'), [0, alto + 0.02, 0])
  addMesh(g, new THREE.BoxGeometry(ancho * 0.22, 0.38, 0.06), mat('#334155'), [0, 0.22, fondo / 2 + 0.02])
  const ventanas = Math.max(2, Math.round(alto / 0.36))
  for (let i = 0; i < ventanas; i += 1) {
    addMesh(
      g,
      new THREE.BoxGeometry(ancho * 0.18, 0.14, 0.04),
      mat('#93C5FD', { emissive: '#1D4ED8', emissiveIntensity: 0.18, roughness: 0.25 }),
      [-ancho * 0.24, 0.34 + i * 0.3, fondo / 2 + 0.02],
      { castShadow: false },
    )
    addMesh(
      g,
      new THREE.BoxGeometry(ancho * 0.18, 0.14, 0.04),
      mat('#93C5FD', { emissive: '#1D4ED8', emissiveIntensity: 0.18, roughness: 0.25 }),
      [ancho * 0.24, 0.34 + i * 0.3, fondo / 2 + 0.02],
      { castShadow: false },
    )
  }
  addMesh(g, new THREE.BoxGeometry(0.08, alto, fondo * 0.92), mat('#94A3B8'), [-ancho / 2 + 0.02, alto / 2, 0])
  return g
}

function crearPin() {
  const g = new THREE.Group()
  addMesh(g, new THREE.SphereGeometry(0.3, 16, 12), mat(COLORES.verdeClaro, { emissive: COLORES.verde, emissiveIntensity: 0.22 }), [0, 0.58, 0])
  addMesh(g, new THREE.ConeGeometry(0.18, 0.46, 14), mat(COLORES.verde), [0, 0.2, 0], { rotation: [Math.PI, 0, 0] })
  addMesh(g, new THREE.SphereGeometry(0.11, 10, 8), mat(COLORES.blanco), [0, 0.62, 0.2], { castShadow: false })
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

function crearTotem() {
  const g = new THREE.Group()
  addMesh(g, new THREE.BoxGeometry(0.78, 1.85, 0.2), mat(COLORES.verde), [0, 1.02, 0])
  addMesh(g, new THREE.BoxGeometry(0.62, 1.22, 0.04), mat('#052E16', { emissive: '#14532D', emissiveIntensity: 0.4 }), [0, 1.12, 0.11], { castShadow: false })
  addMesh(g, new THREE.CylinderGeometry(0.16, 0.2, 0.18, 10), mat('#E2E8F0'), [0.46, 0.12, 0.18])
  addMesh(g, new THREE.SphereGeometry(0.16, 10, 8), mat(COLORES.cespedClaro), [0.46, 0.32, 0.18])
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

const SEDES_MAX = 3

function poseSede(i, n) {
  const paso = n <= 1 ? 0 : 2.35
  return {
    x: (i - (n - 1) / 2) * paso,
    z: (i % 2) * 0.55,
  }
}

function crearFormaCiudad(ancho, fondo, radio) {
  const forma = new THREE.Shape()
  const x = -ancho / 2
  const y = -fondo / 2
  forma.moveTo(x + radio, y)
  forma.lineTo(x + ancho - radio, y)
  forma.quadraticCurveTo(x + ancho, y, x + ancho, y + radio)
  forma.lineTo(x + ancho, y + fondo - radio)
  forma.quadraticCurveTo(x + ancho, y + fondo, x + ancho - radio, y + fondo)
  forma.lineTo(x + radio, y + fondo)
  forma.quadraticCurveTo(x, y + fondo, x, y + fondo - radio)
  forma.lineTo(x, y + radio)
  forma.quadraticCurveTo(x, y, x + radio, y)
  return forma
}

function crearPlataforma(ancho, fondo, alto, color, y) {
  const geo = new THREE.ExtrudeGeometry(crearFormaCiudad(ancho, fondo, 1.6), {
    depth: alto,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.08,
    bevelSegments: 2,
  })
  geo.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geo, mat(color, { roughness: 0.72 }))
  mesh.position.y = y
  mesh.receiveShadow = true
  mesh.castShadow = true
  return mesh
}

function crearAvenida(mundo, x, z, largo, ancho, rotY = 0) {
  const via = addMesh(
    mundo,
    new THREE.BoxGeometry(largo, 0.04, ancho),
    mat('#94A3B8', { roughness: 0.88 }),
    [x, 0.36, z],
    { rotation: [0, rotY, 0], castShadow: false },
  )
  return via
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
  scene.fog = new THREE.Fog(COLORES.fondo, 30, 50)

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80)
  const estadoCamara = {
    theta: 0.78,
    phi: 0.96,
    radio: 18.5,
    target: new THREE.Vector3(0, 1.15, 0.15),
  }

  scene.add(new THREE.HemisphereLight('#FFFFFF', '#D6DEE8', 1.12))
  const sol = new THREE.DirectionalLight('#FFF7E8', 1.18)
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
  scene.add(new THREE.AmbientLight('#FFFFFF', 0.32))

  const mundo = new THREE.Group()
  scene.add(mundo)

  mundo.add(crearPlataforma(15.2, 12.6, 0.42, COLORES.bisel, -0.28))
  mundo.add(crearPlataforma(14.5, 11.9, 0.28, COLORES.plaza, -0.02))
  mundo.add(crearPlataforma(13.7, 11.1, 0.08, COLORES.plazaClara, 0.24))

  // Avenidas hacia el núcleo y rotonda central
  crearAvenida(mundo, -2.15, -0.15, 4.1, 0.62, 0)
  crearAvenida(mundo, -1.85, 1.45, 3.6, 0.58, 0.72)
  crearAvenida(mundo, 1.9, -1.45, 3.5, 0.56, -0.55)
  crearAvenida(mundo, 1.7, 1.85, 3.7, 0.6, 0.62)
  addMesh(mundo, new THREE.CylinderGeometry(2.05, 2.15, 0.08, 32), mat('#E2E8F0', { roughness: 0.6 }), [0, 0.34, 0])
  addMesh(mundo, new THREE.TorusGeometry(1.9, 0.14, 10, 36), mat(COLORES.verde, { roughness: 0.7 }), [0, 0.38, 0], { rotation: [Math.PI / 2, 0, 0] })

  const posicionesArbol = [
    [-6.3, -4.4, 0.92], [-6.5, 0.3, 0.82], [-6.1, 4.3, 0.9],
    [6.2, -4.2, 0.9], [6.4, 0.5, 0.84],
    [-4.6, 4.6, 0.78], [1.2, 5.1, 0.76],
  ]
  posicionesArbol.forEach(([x, z, s]) => mundo.add(crearArbol(x, z, s)))

  const nodos = {}
  const anclas = {}

  const carpa = new THREE.Group()
  carpa.position.set(-4.35, 0.36, -0.25)
  addMesh(carpa, new THREE.CylinderGeometry(1.4, 1.5, 0.1, 8), mat('#F8FAFC'), [0, 0.05, 0])
  ;[[-0.85, 0.85], [0.85, 0.85], [-0.85, -0.85], [0.85, -0.85]].forEach(([x, z]) => {
    addMesh(carpa, new THREE.CylinderGeometry(0.07, 0.08, 1.05, 8), mat('#FFFFFF'), [x, 0.58, z])
  })
  addMesh(carpa, new THREE.ConeGeometry(1.55, 1.2, 4), mat(COLORES.verde), [0, 1.28, 0], { rotation: [0, Math.PI / 4, 0] })
  addMesh(carpa, new THREE.BoxGeometry(0.72, 0.62, 0.08), mat('#14532D'), [0, 0.42, 1.2])
  const bandera = addMesh(carpa, new THREE.BoxGeometry(0.06, 1.55, 0.58), mat(COLORES.verdeClaro), [-1.7, 1.0, 0.15])
  addMesh(carpa, new THREE.CylinderGeometry(0.03, 0.03, 1.75, 8), mat('#E5E7EB'), [-1.7, 0.95, -0.12])
  const personaCarpa = crearPersona()
  personaCarpa.position.set(0.1, 0.12, 0.55)
  carpa.add(personaCarpa)
  marcarNodo(carpa, 'carpa')
  mundo.add(carpa)
  nodos.carpa = carpa
  anclas.carpa = new THREE.Vector3(-4.35, 2.4, -0.25)

  const torre = new THREE.Group()
  torre.position.set(0, 0.38, 0)
  addMesh(torre, new THREE.CylinderGeometry(1.62, 1.78, 0.22, 28), mat('#FFFFFF'), [0, 0.12, 0])
  addMesh(torre, new THREE.CylinderGeometry(1.5, 1.58, 0.16, 28), mat(COLORES.verde), [0, 0.3, 0])
  addMesh(torre, new THREE.CylinderGeometry(1.28, 1.38, 1.35, 28), mat('#FFFFFF'), [0, 1.05, 0])
  addMesh(torre, new THREE.CylinderGeometry(1.34, 1.34, 0.95, 28), mat('#1E3A5F', { roughness: 0.22, metalness: 0.28 }), [0, 2.15, 0])
  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2
    addMesh(
      torre,
      new THREE.BoxGeometry(0.28, 0.42, 0.05),
      mat('#7DD3FC', { emissive: '#38BDF8', emissiveIntensity: 0.28, roughness: 0.2 }),
      [Math.cos(ang) * 1.32, 2.15, Math.sin(ang) * 1.32],
      { rotation: [0, -ang, 0], castShadow: false },
    )
  }
  addMesh(torre, new THREE.CylinderGeometry(1.62, 1.62, 0.16, 28), mat('#FFFFFF'), [0, 2.72, 0])
  const radar = new THREE.Group()
  radar.position.set(0.15, 2.88, 0)
  addMesh(radar, new THREE.CylinderGeometry(0.08, 0.1, 0.28, 10), mat('#94A3B8'), [0, 0.12, 0])
  addMesh(radar, new THREE.SphereGeometry(0.34, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat('#E2E8F0', { metalness: 0.35, roughness: 0.3 }), [0, 0.28, 0], { rotation: [Math.PI, 0, 0] })
  addMesh(radar, new THREE.CylinderGeometry(0.03, 0.03, 0.28, 8), mat('#64748B'), [0, 0.42, 0])
  torre.add(radar)
  const baliza = addMesh(
    torre,
    new THREE.SphereGeometry(0.14, 12, 10),
    mat(COLORES.alerta, { emissive: COLORES.alerta, emissiveIntensity: 0.35 }),
    [0.62, 2.98, 0],
  )
  marcarNodo(torre, 'torre')
  mundo.add(torre)
  nodos.torre = torre
  anclas.torre = new THREE.Vector3(0, 3.75, 0)

  const estacion = new THREE.Group()
  estacion.position.set(-3.95, 0.36, 3.15)
  addMesh(estacion, new THREE.CylinderGeometry(1.6, 1.7, 0.14, 24), mat('#FFFFFF'), [0, 0.08, 0])
  addMesh(estacion, new THREE.TorusGeometry(1.15, 0.08, 8, 24, Math.PI), mat(COLORES.verde), [0, 1.15, 0])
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
  anclas.estacion = new THREE.Vector3(-3.95, 2.3, 3.15)

  const sedesGrupo = new THREE.Group()
  sedesGrupo.position.set(2.85, 0.38, 3.85)
  marcarNodo(sedesGrupo, 'sedes')
  mundo.add(sedesGrupo)
  nodos.sedes = sedesGrupo
  anclas.sedes = new THREE.Vector3(2.85, 2.9, 3.85)

  const ruta = new THREE.Group()
  const curva = new THREE.CatmullRomCurve3([
    new THREE.Vector3(5.15, 0.42, -5.15),
    new THREE.Vector3(6.55, 0.42, -2.5),
    new THREE.Vector3(6.65, 0.42, 1.15),
    new THREE.Vector3(5.75, 0.42, 4.35),
    new THREE.Vector3(3.55, 0.42, 5.45),
  ])
  const puntos = curva.getPoints(64)
  for (let i = 0; i < puntos.length - 1; i += 1) {
    const a = puntos[i]
    const b = puntos[i + 1]
    const largo = new THREE.Vector3().subVectors(b, a).length()
    const tramo = addMesh(ruta, new THREE.BoxGeometry(0.58, 0.05, largo), mat('#64748B', { roughness: 0.9 }), [
      (a.x + b.x) / 2, 0.38, (a.z + b.z) / 2,
    ], { castShadow: false })
    tramo.lookAt(b.x, 0.38, b.z)
  }
  const van = crearVehiculo(COLORES.teal, 0.85)
  const bus = crearVehiculo(COLORES.coral, 1.15)
  ruta.add(van)
  ruta.add(bus)
  marcarNodo(ruta, 'ruta')
  mundo.add(ruta)
  nodos.ruta = ruta
  anclas.ruta = new THREE.Vector3(7.2, 1.5, 0.6)

  const totemCal = crearTotem()
  totemCal.position.set(2.85, 0.36, -3.95)
  marcarNodo(totemCal, 'totem-calendario')
  mundo.add(totemCal)
  nodos['totem-calendario'] = totemCal
  anclas['totem-calendario'] = new THREE.Vector3(2.85, 2.75, -3.95)

  const totemStats = crearTotem()
  totemStats.position.set(4.15, 0.36, -3.55)
  marcarNodo(totemStats, 'totem-estadisticas')
  mundo.add(totemStats)
  nodos['totem-estadisticas'] = totemStats
  anclas['totem-estadisticas'] = new THREE.Vector3(4.15, 2.75, -3.55)

  const totemCot = crearTotem()
  totemCot.position.set(5.25, 0.36, -2.95)
  marcarNodo(totemCot, 'totem-cotizaciones')
  mundo.add(totemCot)
  nodos['totem-cotizaciones'] = totemCot
  anclas['totem-cotizaciones'] = new THREE.Vector3(5.25, 2.75, -2.95)

  const curvaSobres = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-3.5, 1.4, -0.15),
    new THREE.Vector3(-1.8, 2.5, -0.05),
    new THREE.Vector3(-0.7, 2.15, 0),
  )
  for (let i = 0; i <= 10; i += 1) {
    const p = curvaSobres.getPoint(i / 10)
    addMesh(mundo, new THREE.SphereGeometry(0.045, 8, 6), mat(COLORES.dorado, { emissive: COLORES.dorado, emissiveIntensity: 0.25 }), [p.x, p.y, p.z], { castShadow: false })
  }

  const sobreIda = crearSobre(COLORES.dorado)
  const sobreIda2 = crearSobre('#FFFFFF')
  const sobreVuelta = crearSobre(COLORES.doradoOscuro)
  mundo.add(sobreIda)
  mundo.add(sobreIda2)
  mundo.add(sobreVuelta)

  const curvaTarea = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 1.6, 0.2),
    new THREE.Vector3(-1.9, 2.1, 1.6),
    new THREE.Vector3(-3.7, 1.15, 3.05),
  )
  const fichaTarea = new THREE.Group()
  addMesh(fichaTarea, new THREE.BoxGeometry(0.42, 0.08, 0.28), mat(COLORES.verdeClaro, { emissive: COLORES.verde, emissiveIntensity: 0.45 }), [0, 0, 0], { castShadow: false })
  fichaTarea.visible = false
  mundo.add(fichaTarea)

  const curvaSalida = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-3.6, 0.42, 3.05),
    new THREE.Vector3(-0.4, 0.42, 3.6),
    new THREE.Vector3(2.2, 0.42, 3.75),
  )
  const recreadorSalida = crearPersona()
  recreadorSalida.visible = false
  mundo.add(recreadorSalida)

  let datos = opciones.datos || {}
  let disposed = false
  let frame = 0
  let t0 = performance.now()
  let pointer = { down: false, x: 0, y: 0, dragged: false }
  const raycaster = new THREE.Raycaster()
  const mouse = new THREE.Vector2()
  const posesSede = []

  function reconstruirSedes(payload) {
    while (sedesGrupo.children.length) {
      const hijo = sedesGrupo.children[0]
      sedesGrupo.remove(hijo)
      disposeObject(hijo)
    }
    posesSede.length = 0
    const sedes = (payload.sedes_destacadas || []).slice(0, SEDES_MAX)
    const n = Math.max(sedes.length, 1)
    sedes.forEach((sede, i) => {
      const pose = poseSede(i, n)
      posesSede.push(pose)
      const alto = 1.2 + (i % 3) * 0.18
      const edificio = crearEdificio(1.05, alto, 0.92)
      edificio.position.set(pose.x, 0, pose.z)
      const pin = crearPin()
      pin.position.set(pose.x, alto + 0.15, pose.z)
      pin.userData.float = true
      sedesGrupo.add(edificio)
      sedesGrupo.add(pin)
      const rec = crearPersona()
      rec.position.set(pose.x + 0.15, 0.02, pose.z + 0.85)
      sedesGrupo.add(rec)
      if (sede.alerta_sin_recreador) {
        const alerta = addMesh(
          sedesGrupo,
          new THREE.SphereGeometry(0.11, 10, 8),
          mat(COLORES.alerta, { emissive: COLORES.alerta, emissiveIntensity: 0.85 }),
          [pose.x, alto + 1.15, pose.z],
        )
        alerta.userData.pulse = true
      }
    })
    if ((payload.sedes_restantes_count || 0) > 0 && sedes.length) {
      const cluster = crearPin()
      cluster.position.set(1.15, 1.15, -1.55)
      cluster.userData.clusterPin = true
      marcarNodo(cluster, 'cluster')
      cluster.traverse((obj) => { obj.userData.clusterPin = true })
      sedesGrupo.add(cluster)
    }
    marcarNodo(sedesGrupo, 'sedes')
    sedesGrupo.traverse((obj) => {
      if (obj.userData?.clusterPin) obj.userData.nodeId = 'cluster'
    })
  }

  function aplicarDatos(payload = {}) {
    datos = payload || {}
    reconstruirSedes(datos)
    const alerta = (datos.alertas_urgentes || 0) > 0 || (datos.por_programar || 0) > 0
    baliza.material.emissiveIntensity = alerta ? 1 : 0.2
    sobreVuelta.visible = Boolean(datos.flujo_retorno)
    fichaTarea.visible = (datos.asignaciones_activas || 0) > 0 || (datos.programadas_por_salir || 0) > 0
    recreadorSalida.visible = (datos.sedes_destacadas || []).some((s) => s.en_curso)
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
    if (w < 480) {
      estadoCamara.radio = 26.4
      estadoCamara.phi = 1.02
      estadoCamara.target.set(0.1, 0.45, 0.4)
      camera.setViewOffset(w, h, 0, Math.round(h * 0.06), w, h)
    } else if (w < 900) {
      estadoCamara.radio = 23.6
      estadoCamara.target.set(0.15, 0.7, 0.3)
      camera.clearViewOffset()
    } else {
      estadoCamara.radio = 20.2
      estadoCamara.phi = 0.98
      estadoCamara.target.set(0.1, 0.75, 0.3)
      camera.clearViewOffset()
    }
    actualizarCamara()
  }

  function proyectarEtiquetas() {
    const rect = canvas.getBoundingClientRect()
    const labels = Object.entries(anclas)
      .filter(([id]) => id !== 'sedes' && id !== 'ruta')
      .map(([id, pos]) => {
        const v = pos.clone().project(camera)
        return {
          id,
          x: (v.x * 0.5 + 0.5) * rect.width,
          y: (-v.y * 0.5 + 0.5) * rect.height,
          visible: v.z < 1,
        }
      })
    const sedes = (datos.sedes_destacadas || []).slice(0, SEDES_MAX)
    sedes.forEach((sede, i) => {
      const pose = posesSede[i] || poseSede(i, Math.max(sedes.length, 1))
      const local = new THREE.Vector3(pose.x, 2.55, pose.z)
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
      const local = new THREE.Vector3(1.15, 2.15, -1.55)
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
    vanPos.y += 0.95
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
    busPos.y += 1
    const busP = busPos.project(camera)
    const rutaTur = (datos.rutas_activas || []).find((r) => r.tipo === 'turismo')
    labels.push({
      id: 'pin-bus',
      texto: rutaTur?.destino || 'Turismo',
      x: (busP.x * 0.5 + 0.5) * rect.width,
      y: (-busP.y * 0.5 + 0.5) * rect.height,
      visible: busP.z < 1,
    })
    onLabels({ labels, ancho: rect.width, alto: rect.height })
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
    const pIda = curvaSobres.getPoint(ida)
    if (pIda) sobreIda.position.copy(pIda)
    sobreIda.rotation.y = t
    const pIda2 = curvaSobres.getPoint((ida + 0.45) % 1)
    if (pIda2) sobreIda2.position.copy(pIda2)
    if (sobreVuelta.visible) {
      const vuelta = (t * 0.16 + 0.4) % 1
      sobreVuelta.position.lerpVectors(new THREE.Vector3(-0.4, 2.05, -1.25), new THREE.Vector3(-4.4, 1.25, -1.7), vuelta)
    }
    if (fichaTarea.visible) {
      const avance = (t * 0.22) % 1
      const punto = curvaTarea.getPoint(avance)
      if (punto) fichaTarea.position.copy(punto)
      fichaTarea.rotation.y = t * 1.6
      const pulsoFicha = 1 + Math.sin(t * 6) * 0.08
      fichaTarea.scale.setScalar(pulsoFicha)
    }
    if (recreadorSalida.visible) {
      const avance = (t * 0.12) % 1
      const punto = curvaSalida.getPoint(avance)
      if (punto) recreadorSalida.position.copy(punto)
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
    onSelect(nodoDesdeEvento(event))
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
      fichaTarea.visible = true
      fichaTarea.scale.setScalar(1.45)
      setTimeout(() => {
        sobreIda.scale.setScalar(1)
        fichaTarea.scale.setScalar(1)
      }, 600)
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
