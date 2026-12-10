import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cityPoint, districtAreas, districtAt, districtBorders, districts, openLand, parkingBays, parkingSize, parkTrails, places, quay, riverBridges,
  riverConnections, riverEast as shoreEast, riverWest as shoreWest, roadSegments, stops, townScale, worldBounds } from './world-data.js'
import { availableUtility, utilityLines } from './utility-network.js'
import { sewerRoutes } from './urban-utilities.js'

const TAU = Math.PI * 2
const ROAD = 0x757f8c
const PAVING = 0xe6ddc9
const closeUpSpan = 8

function rand(seed) {
  let next = seed
  return () => {
    next = (Math.imul(next, 1664525) + 1013904223) >>> 0
    return next / 4294967296
  }
}

function vary(color, luminance) {
  return new THREE.Color(color).offsetHSL(0, 0, luminance)
}

function point(x, y, z) {
  return new THREE.Vector3(x, y, z)
}

export function interpolatePose(entity, fraction, result = {}) {
  const x = entity.prevX ?? entity.x
  const z = entity.prevZ ?? entity.z
  const from = entity.prevHeading ?? entity.heading
  const jump = Math.abs(x - entity.x) + Math.abs(z - entity.z) > 13
  const amount = jump ? 1 : THREE.MathUtils.clamp(fraction, 0, 1)
  result.x = THREE.MathUtils.lerp(x, entity.x, amount)
  result.z = THREE.MathUtils.lerp(z, entity.z, amount)
  result.heading = from + Math.atan2(Math.sin(entity.heading - from), Math.cos(entity.heading - from)) * amount
  return result
}

export function createScene(container, callbacks = {}) {
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-180, 180, 130, -130, 0.2, 8000)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, globalThis.innerWidth < 720 ? 1.13 : 1.3))
  renderer.setClearColor(0xdceef8, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.07
  const canvas = renderer.domElement
  canvas.className = 'town-canvas'
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.setAttribute('aria-label', '可以旋转、平移和缩放的松风市 3D 地图')
  container.prepend(canvas)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.09
  controls.rotateSpeed = 0.62
  controls.panSpeed = 0.72
  controls.zoomSpeed = 0.82
  controls.minZoom = 0.68
  controls.zoomToCursor = true
  controls.screenSpacePanning = false
  controls.minPolarAngle = 0.13
  controls.maxPolarAngle = 1.22

  const defaultTarget = point((worldBounds.minX + worldBounds.maxX) / 2, -5, (worldBounds.minZ + worldBounds.maxZ) / 2)
  const defaultCamera = defaultTarget.clone().add(point(895, 1545, 1370))
  controls.target.copy(defaultTarget)
  camera.position.copy(defaultCamera)
  controls.update()
  const mapRotation = camera.quaternion.clone().invert()
  let viewWidth = 1, viewHeight = 1
  function projectedExtent(width, length) {
    const across = point(width / 2, 0, length / 2).applyQuaternion(mapRotation)
    const diagonal = point(width / 2, 0, -length / 2).applyQuaternion(mapRotation)
    return { width: 2 * Math.max(Math.abs(across.x), Math.abs(diagonal.x)),
      height: 2 * Math.max(Math.abs(across.y), Math.abs(diagonal.y)) }
  }
  const overview = projectedExtent(worldBounds.maxX - worldBounds.minX, worldBounds.maxZ - worldBounds.minZ)

  const hemisphere = new THREE.HemisphereLight(0xf0f8ff, 0x9c9d74, 2.12)
  const sun = new THREE.DirectionalLight(0xfff0d9, 2.56)
  sun.position.set(-75, 112, 52)
  sun.castShadow = true
  sun.shadow.camera.left = -1800
  sun.shadow.camera.right = 1800
  sun.shadow.camera.top = 1670
  sun.shadow.camera.bottom = -1670
  sun.shadow.camera.far = 6000
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.12
  sun.shadow.bias = -0.00016
  sun.shadow.radius = 3.5
  sun.shadow.intensity = 0.87
  const fill = new THREE.DirectionalLight(0xc7d9ff, 0.38)
  fill.position.set(55, 45, -65)
  scene.add(hemisphere, sun, sun.target, fill)

  const layers = Object.fromEntries([
    'ground', 'water', 'roads', 'buildings', 'plants', 'residents', 'traffic', 'focus', 'alerts', 'land-use', 'water-network', 'power-network', 'sewer-network',
  ].map(key => {
    const group = new THREE.Group()
    group.name = key
    scene.add(group)
    return [key, group]
  }))
  const geometries = new Map()
  const materials = new Map()
  const districtPaints = new Map()
  const districtLines = []
  const reservedPlots = new Map()
  const boundsOf = outline => ({ left: Math.min(...outline.map(p => p.x)), right: Math.max(...outline.map(p => p.x)),
    top: Math.min(...outline.map(p => p.z)), bottom: Math.max(...outline.map(p => p.z)) })
  const openGround = openLand.map(area => ({ ...area, ...boundsOf(area.outline) }))
  const includesPoint = (area, x, z) => x >= area.left && x <= area.right && z >= area.top && z <= area.bottom
  const groundPaint = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.83 })
  const residentMaterials = []
  const paint = rand(7467219)
  const placePicks = []
  const residentsById = new Map()
  const vehiclesById = new Map()
  const lamplight = []
  const movingWater = []
  const streetLights = []
  const animatedProps = []
  let harborVessel
  const plannedModels = new Map()
  const upgradeModels = new Map()
  const incidentModels = new Map()

  function geometry(key, make) {
    if (!geometries.has(key)) geometries.set(key, make())
    return geometries.get(key)
  }

  function material(color, kind = 'paint') {
    const tint = new THREE.Color(color)
    const key = `${tint.getHex()}/${kind}`
    if (!materials.has(key)) {
      if (kind === 'unlit') {
        materials.set(key, new THREE.MeshBasicMaterial({ color: tint }))
      } else {
        const parameters = { color: tint, roughness: 0.83 }
        if (kind === 'glass') {
          parameters.roughness = 0.34
          parameters.metalness = 0.03
        }
        if (kind === 'window' || kind === 'lamp') {
          parameters.emissive = new THREE.Color(kind === 'window' ? 0xffbf62 : tint)
          parameters.emissiveIntensity = 0
        }
        if (kind === 'resident') {
          parameters.emissive = tint
          parameters.emissiveIntensity = 0.04
          parameters.roughness = 0.72
        }
        const paintMaterial = new THREE.MeshStandardMaterial(parameters)
        paintMaterial.userData.kind = kind
        materials.set(key, paintMaterial)
        if (kind === 'resident') residentMaterials.push(paintMaterial)
      }
    }
    return materials.get(key)
  }

  function group(parent, x = 0, y = 0, z = 0, rotation = 0) {
    const node = new THREE.Group()
    node.position.set(x, y, z)
    node.rotation.y = rotation
    parent.add(node)
    return node
  }

  function mesh(parent, shape, color, x, y, z, options = {}) {
    const node = new THREE.Mesh(shape, typeof color === 'object' && color.isMaterial ? color : material(color, options.kind))
    node.position.set(x, y, z)
    node.castShadow = options.shadow ?? true
    node.receiveShadow = options.receive ?? true
    parent.add(node)
    return node
  }

  function box(parent, width, height, depth, x, y, z, color, radius = 0, options) {
    const bevel = Math.min(radius, width / 3, height / 3, depth / 3)
    const shape = geometry(`box/${width}/${height}/${depth}/${bevel}`, () =>
      bevel > 0 ? new RoundedBoxGeometry(width, height, depth, 1, bevel) : new THREE.BoxGeometry(width, height, depth))
    return mesh(parent, shape, color, x, y, z, options)
  }

  function ellipsoid(parent, width, height, depth, x, y, z, color, options) {
    const shape = geometry('round', () => new THREE.SphereGeometry(1, 11, 8))
    const node = mesh(parent, shape, color, x, y, z, options)
    node.scale.set(width / 2, height / 2, depth / 2)
    return node
  }

  function cylinder(parent, radius, depth, x, y, z, color, options = {}, top = radius) {
    const shape = geometry(`cyl/${radius}/${top}/${depth}`, () => new THREE.CylinderGeometry(top, radius, depth, 12))
    return mesh(parent, shape, color, x, y, z, options)
  }

  function beam(parent, from, to, width, color, options) {
    const delta = new THREE.Vector3().subVectors(to, from)
    const center = from.clone().add(to).multiplyScalar(0.5)
    const node = box(parent, width, delta.length(), width, center.x, center.y, center.z, color, 0, options)
    node.quaternion.setFromUnitVectors(point(0, 1, 0), delta.normalize())
    return node
  }

  function shapeMesh(parent, outline, color, y = 0, depth = 0) {
    const shape = new THREE.Shape()
    for (const [index, [x, z]] of outline.entries()) {
      if (!index) shape.moveTo(x, -z)
      else shape.lineTo(x, -z)
    }
    shape.closePath()
    const geo = depth
      ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.34, bevelThickness: 0.23, bevelSegments: 1, steps: 1 })
      : new THREE.ShapeGeometry(shape)
    geo.rotateX(-Math.PI / 2)
    return mesh(parent, geo, color, 0, y, 0, { shadow: false })
  }

  function buildTerrain(parent) {
    const south = worldBounds.maxZ
    const north = worldBounds.minZ
    const west = worldBounds.minX
    const shoreline = []
    const shoreStep = 5
    for (let z = north; z < south; z += shoreStep) shoreline.push([shoreWest(z), z])
    shoreline.push([shoreWest(south), south])
    const terrain = [
      [west, north + 5], [west + 1.5, north + 1.7], [west + 5.2, north], ...shoreline,
      [west + 8, south], [west + 3, south - 1.5], [west + 0.3, south - 4], [west - 0.8, south - 8],
    ]
    shapeMesh(parent, terrain, 0xa8bf8c, -1.14, 0.9)
    shapeMesh(parent, terrain, 0xb5d19f, 0.015)
    const eastEdge = shoreline.map(([, z]) => [shoreEast(z), z]).reverse()
    const water = [...shoreline, [shoreEast(south) + 0.8, south], ...eastEdge, [shoreWest(north), north]]
    shapeMesh(parent, water, 0x72b8c5, -0.65, 0.38)
    shapeMesh(parent, water, 0x81ced4, -0.13)
    const far = worldBounds.maxX
    const eastTerrain = [...eastEdge].reverse().concat([[far - 4, south], [far, south - 7], [far + 2, 51],
      [far - 1, -91], [far - 1, north + 4], [far - 8, north]])
    shapeMesh(parent, eastTerrain, 0x9eae8c, -1.14, 0.91)
    shapeMesh(parent, eastTerrain, 0xbdc99d, 0.015)
    for (let z = north + shoreStep; z < south; z += shoreStep) {
      beam(parent, point(shoreWest(z-shoreStep) - 0.16, -0.036, z-shoreStep), point(shoreWest(z)-0.14, -0.036, z), 0.32, 0xe1cd9b, { shadow: false })
      beam(parent, point(shoreEast(z-shoreStep) + 0.15, -0.1, z-shoreStep), point(shoreEast(z)+0.15, -0.1, z), 0.27, 0xd9cb99, { shadow: false })
    }
    const ripple = new THREE.MeshBasicMaterial({ color: 0xd8f7ed, transparent: true, opacity: 0.67, depthWrite: false })
    for (let i = 0; i < 92; i += 1) {
      const z = north + 4 + paint() * (south - north - 8)
      const x = shoreWest(z) + 0.8 + paint() * 9.3
      const node = ellipsoid(layers.water, 0.9 + paint() * 2.15, 0.017, 0.10 + paint() * 0.17, x, -0.085, z, ripple, { shadow: false, receive: false })
      movingWater.push({ node, x, z, width: node.scale.x, phase: paint() * TAU })
    }
    for (const z of riverBridges) {
      const westBank = shoreWest(z) - 2
      const span = shoreEast(z) + 2 - westBank
      box(parent, span, 0.52, 8.05, westBank + span / 2, -0.17, z, 0xb5ada1, 0.05)
      for (const x of [westBank + 3.2, westBank + span - 3.2]) {
        box(parent, 1.45, 1.2, 6.1, x, -0.61, z, 0xaaa69a, 0.1)
      }
      for (const side of [-1, 1]) {
        box(parent, span, 0.22, 0.22, westBank + span / 2, 0.73, z + side * 3.83, 0xe6d6bb, 0.04)
        for (let x = westBank; x <= westBank + span; x += 2.1) box(parent, 0.19, 0.59, 0.19, x, 0.45, z + side * 3.83, 0xa3a9a1)
      }
    }
    for (const [key, shore] of Object.entries(riverConnections)) {
      const intake = key === 'intake'
      const site = places[intake ? 'river_intake' : 'wastewater_plant']
      beam(parent, point(site.x, 0.26, site.z), point(shore.x, 0.26, shore.z), 0.64, intake ? 0x3e868b : 0x657c74)
      cylinder(parent, 0.82, 1.1, shore.x, -0.10, shore.z, intake ? 0x73a9a9 : 0x728c80)
    }
    for (let i = 0; i < 9; i += 1) {
      const z = -90 + i * 22
      const x = shoreWest(z) + 0.7
      for (let j = 0; j < 6; j += 1) {
        ellipsoid(parent, 0.35 + paint() * 0.75, 0.16 + paint() * 0.23, 0.28 + paint() * 0.62, x + (paint() - 0.5) * 1.5, 0.006, z + (paint() - 0.5) * 5, paint() > 0.5 ? 0xd4cbad : 0xb5b6a4)
      }
    }
    const dockZ = 26
    const dockX = shoreWest(dockZ)
    const dock = group(parent, dockX + 1.1, 0.04, dockZ)
    for (let i = 0; i < 9; i += 1) box(dock, 0.39, 0.22, 3.0, i * 0.40 - 1.45, 0.18, 0, i % 2 ? 0xcf9c6e : 0xb8845c, 0.045)
    for (const px of [-1.37, 1.68]) for (const pz of [-1.28, 1.28]) cylinder(dock, 0.15, 0.8, px, 0.23, pz, 0x96694f)
    const canoe = group(layers.water, dockX + 4.2, -0.04, dockZ + 1.8, 0.43)
    ellipsoid(canoe, 1.25, 0.46, 3.2, 0, 0.17, 0, 0xd18559)
    ellipsoid(canoe, 0.92, 0.23, 2.68, 0, 0.35, 0, 0xf5ce90)
    for (const z of [-0.57, 0.56]) box(canoe, 0.92, 0.12, 0.28, 0, 0.44, z, 0xad764f, 0.035)
    animatedProps.push((elapsed) => { canoe.position.y = -0.07 + Math.sin(elapsed * 1.8) * 0.035; canoe.rotation.z = Math.sin(elapsed * 1.1) * 0.052 })

    const pier = group(parent, Math.max(quay.x, shoreEast(quay.z)), 0, quay.z)
    box(pier, 8.4, 0.48, 28, -3.1, 0.09, 0, 0xb8b2a0, 0.13)
    for (const z of [-11, -5, 4, 10]) cylinder(pier, 0.32, 1.26, -6.5, 0.28, z, 0x616e75)
    for (const z of [-8, 7]) {
      box(pier, 2.9, 0.83, 3.3, -0.7, 0.64, z, 0x526a77, 0.13)
      box(pier, 0.82, 9.0, 0.88, -0.7, 5.08, z, 0xd5a64e, 0.12)
      beam(pier, point(-0.8, 9.2, z), point(-10.5, 7.7, z), 0.53, 0xe3b959)
      beam(pier, point(-0.7, 10.2, z), point(-10.5, 7.7, z), 0.17, 0x626f7b)
      cylinder(pier, 0.085, 3.1, -10.5, 6.05, z, 0x4d5a67)
    }
    harborVessel = group(layers.water, shoreEast(quay.z) - 10.4, 0, quay.approach)
    harborVessel.visible = false
    ellipsoid(harborVessel, 5.0, 1.9, 16, 0, 0.52, 0, 0x406f82)
    box(harborVessel, 4.65, 0.46, 12.1, 0, 1.01, 0.25, 0xa58f75, 0.17)
    box(harborVessel, 3.55, 2.08, 2.72, 0, 2.24, 4.4, 0xf4e9d7, 0.13)
    box(harborVessel, 3.35, 0.71, 0.15, 0, 2.55, 2.98, 0x6b9ca7, 0.05)
    for (const [i, color] of [0xcf795b, 0xe9bd6a, 0x75a79d, 0xae7678].entries()) {
      box(harborVessel, 1.84, 1.22, 3.28, (i % 2 ? 1 : -1) * 0.96, 1.78, -1.31 - Math.floor(i / 2) * 3.5, color, 0.08)
    }
    const colors = { woodland: 0x81a170, quarry: 0xc6b396, park: 0xa1c68c, reserved: 0xcbd7a3,
      grain: 0xc6aa70, vegetable: 0xa49868, fruit: 0x9eae73, dairy: 0x9cba71, pork: 0xbfb486, poultry: 0xc4bf84 }
    for (const area of openGround) {
      const layer = area.use === 'reserved' ? layers['land-use'] : parent
      const polygon = area.outline.map(({ x, z }) => [x, z]);
      const terrain = shapeMesh(layer, polygon, colors[area.use], 0.025)
      if (area.use === 'reserved') reservedPlots.set(area.site, terrain)
      if (places[area.site].agriculture) farmLand(parent, area)
      if (area.site === 'estuary_city_park') {
        const x = (area.left + area.right) / 2, z = (area.top + area.bottom) / 2
        shapeMesh(parent, [[x-156,z-67],[x-91,z-104],[x+19,z-77],[x+110,z-109],[x+165,z-33],
          [x+95,z+44],[x+10,z+52],[x-68,z+27],[x-139,z+49]], 0x80bab3, 0.044)
      }
      if (area.use !== 'quarry') continue
      const centerX = (area.left + area.right) / 2
      const centerZ = (area.top + area.bottom) / 2
      for (const [scale, tint] of [[0.82, 0xb7a489], [0.63, 0xaa977c], [0.44, 0x9e896d]]) {
        const face = polygon.map(([x, z]) => [centerX + (x - centerX) * scale, centerZ + (z - centerZ) * scale]);
        shapeMesh(parent, face, tint, 0.034 + (1 - scale) * 0.025)
      }
      for (let rock = 0; rock < 26; rock++) {
        const x = centerX + (paint() - 0.5) * (area.right - area.left) * 0.85
        const z = centerZ + (paint() - 0.5) * (area.bottom - area.top) * 0.85
        ellipsoid(parent, 1.2 + paint() * 2.8, 0.35 + paint() * 0.8, 1.1 + paint() * 2, x, 0.22, z, paint() < 0.5 ? 0xb5a391 : 0x958b7c)
      }
    }
  }

  function farmLand(parent, area) {
    const { left, right, top, bottom, use } = area
    const animal = ['dairy', 'pork', 'poultry'].includes(use)
    const tones = use === 'grain' ? [0xd0b566, 0xb99861, 0xd8c27d] : use === 'vegetable'
      ? [0x7a9a55, 0xabc47a, 0x638d57] : [0x94ae70, 0x9dbe80, 0x8ca66a]
    const rows = animal ? 4 : 6
    const section = (bottom - top) / rows
    const plain = { shadow: false }
    for (let row = 0; row < rows; row++) {
      const z = top + (row + 0.5) * section
      const color = tones[row % tones.length]
      box(parent, right - left - 12, 0.034, section - 8, (left + right) / 2, 0.06, z, color, 0, plain)
      if (!animal && use !== 'fruit') {
        for (let x = left + 11; x < right - 9; x += 7.8) {
          box(parent, 2.85, 0.085, section - 13, x, 0.091, z, vary(color, row % 2 ? -0.105 : 0.065), 0, plain)
        }
      }
      if (animal) {
        box(parent, right - left, 0.65, 0.52, (left + right) / 2, 0.47, z - section / 2 + 2, 0x917c59, 0, plain)
        for (let x = left + 8; x < right - 8; x += 13) box(parent, 0.28, 1.1, 0.28, x, 0.58, z - section / 2 + 2, 0xd5c49f, 0, plain)
        for (let i = 0; i < 9; i++) {
          const px = left + 14 + paint() * (right - left - 28)
          const pz = z + (paint() - 0.5) * (section - 24)
          const size = use === 'dairy' ? 1 : use === 'pork' ? 0.67 : 0.32
          const stock = use === 'dairy' ? 0xe4d9c4 : use === 'pork' ? 0xd29986 : 0xece2cb
          const figure = group(parent, px, 0.07, pz, paint() * TAU)
          figure.scale.setScalar(size)
          box(figure, 1.1, 0.94, 2.12, 0, 1.02, 0, stock, 0)
          box(figure, 0.63, 0.62, 0.57, 0, 1.18, 1.16, use === 'dairy' ? 0x776454 : stock, 0)
          for (const x of [-0.34, 0.34]) for (const dz of [-0.67, 0.67]) box(figure, 0.19, 0.62, 0.19, x, 0.38, dz, 0x766452, 0)
        }
      }
    }
    if (use === 'fruit') {
      const crown = geometry('farm-crown', () => new THREE.IcosahedronGeometry(1.25, 0))
      for (let x = left + 10; x < right - 7; x += 13) for (let z = top + 11; z < bottom - 9; z += 16) {
        if ((z - top) % section < 8) continue
        box(parent, 0.24, 1.85, 0.24, x, 0.96, z, 0x8d7457)
        const canopy = mesh(parent, crown, Math.floor((z - top) / section) % 2 ? 0x759846 : 0x86a254, x, 2.2, z)
        canopy.scale.set(1.6, 1.18, 1.46)
      }
    }
    for (const x of [left + 1.5, right - 1.5]) {
      box(parent, 2.4, 0.042, bottom - top, x, 0.052, (top + bottom) / 2, 0xd2c2a1, 0, plain)
      if (animal) box(parent, 0.3, 0.62, bottom - top, x, 0.49, (top + bottom) / 2, 0xa38661, 0, plain)
    }
  }

  function buildLandUse() {
    const layer = layers['land-use']
    for (const { id, outline } of districtAreas) {
      if (!districtPaints.has(id)) districtPaints.set(id, new THREE.MeshBasicMaterial({ color: districts[id].color,
        transparent: true, opacity: 0.105, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }))
      const fill = shapeMesh(layer, outline.map(({ x, z }) => [x, z]), districtPaints.get(id), 0.111)
      fill.renderOrder = 1
    }
    const border = new THREE.LineDashedMaterial({ color: 0xfff9e8, dashSize: 3.5, gapSize: 2.4,
      transparent: true, opacity: 0.78, depthWrite: false })
    const highlight = new THREE.LineDashedMaterial({ color: 0x155747, dashSize: 3.5, gapSize: 1.7,
      transparent: true, opacity: 0.94, depthWrite: false })
    for (const { ids, points } of districtBorders) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points.map(({ x, z }) => point(x, 0.224, z)))
      const line = new THREE.Line(geometry, border)
      line.computeLineDistances()
      line.renderOrder = 2
      layer.add(line)
      districtLines.push({ ids, line, border, highlight })
    }
  }

  function selectDistrict(id) {
    for (const [district, material] of districtPaints) material.opacity = id ? (district === id ? 0.23 : 0.061) : 0.105
    for (const { ids, line, border, highlight } of districtLines) line.material = ids.includes(id) ? highlight : border
  }

  function buildRoads(parent) {
    const junctions = new Map()
    for (const segment of roadSegments) {
      const { from, to, width } = segment
      const horizontal = segment.axis === 'x'
      const length = Math.hypot(to.x - from.x, to.z - from.z)
      const x = (from.x + to.x) / 2
      const z = (from.z + to.z) / 2
      const y = 0.055
      box(parent, horizontal ? length + 1.65 : width + 2.05, 0.14, horizontal ? width + 2.05 : length + 1.65, x, y, z, PAVING, 0.12, { shadow: false })
      box(parent, horizontal ? length + 0.22 : width, 0.024, horizontal ? width : length + 0.22, x, y + 0.085, z, ROAD, 0, { shadow: false })
      if (length > 10) {
        for (let d = -length / 2 + 5.5; d <= length / 2 - 5; d += 3.55) {
          box(parent, horizontal ? 1.45 : 0.11, 0.012, horizontal ? 0.11 : 1.45, horizontal ? x+d : x, y+0.104, horizontal ? z : z+d, 0xf2e8be, 0, { shadow: false })
        }
      }
      for (const endpoint of [from, to]) {
        const key = `${endpoint.x}/${endpoint.z}`
        if (!junctions.has(key)) junctions.set(key, { ...endpoint, width, count: 0, directions: [] })
        const node = junctions.get(key)
        node.count += 1
        const other = endpoint === from ? to : from
        node.directions.push(Math.atan2(other.x-endpoint.x, other.z-endpoint.z))
      }
    }
    for (const junction of junctions.values()) {
      const { x, z, width, count, directions } = junction
      if (count < 3) continue
      box(parent, width + 2.04, 0.14, width + 2.04, x, 0.055, z, PAVING, 0.12, { shadow: false })
      box(parent, width + 0.19, 0.023, width + 0.19, x, 0.141, z, ROAD, 0, { shadow: false })
      for (const angle of directions) {
        const side = group(parent, x, 0.162, z, angle)
        for (let offset = -2.1; offset < 2.2; offset += 0.7) {
          box(side, 0.38, 0.012, 1.22, offset, 0, (width / 2) + 1.13, 0xf5f3dd, 0, { shadow: false })
        }
        box(side, 2.25, 0.012, 0.09, -1.26, 0, width / 2 + 2.1, 0xeae6d7, 0, { shadow: false })
      }
      streetLamp(parent, x+width/2+1.18, z+width/2+1.18, 0.5, 0x687c7f)
      streetLamp(parent, x-width/2-1.18, z-width/2-1.18, 3.7, 0x687c7f)
    }
    for (const bay of parkingBays) {
      const horizontal = Math.abs(Math.sin(bay.heading)) > 0.5
      const width = horizontal ? parkingSize.length : parkingSize.width
      const depth = horizontal ? parkingSize.width : parkingSize.length
      box(parent, width, 0.04, depth, bay.x, 0.039, bay.z, 0x999f98, 0.04, { shadow: false })
    }
    for (const stop of stops) busShelter(parent, stop)
  }

  function streetLamp(parent, x, z, angle, color = 0x687c7f) {
    const node = group(parent, x, 0.04, z, angle)
    streetLights.push([x + Math.sin(angle)*0.69, z + Math.cos(angle)*0.69])
    cylinder(node, 0.11, 2.92, 0, 1.46, 0, color, {}, 0.073)
    cylinder(node, 0.22, 0.20, 0, 0.11, 0, color)
    box(node, 0.12, 0.15, 0.66, 0, 2.82, 0.31, color, 0.035)
    box(node, 0.39, 0.17, 0.49, 0, 2.78, 0.68, color, 0.05)
    box(node, 0.28, 0.08, 0.34, 0, 2.685, 0.69, 0xffedbd, 0.02, { kind: 'lamp' })
  }

  function bench(parent, x, z, orientation = 0, color = 0xc49263) {
    const node = group(parent, x, 0.08, z, orientation)
    for (const prefix of [-1, 1]) {
      box(node, 0.12, 0.47, 0.49, prefix * 0.61, 0.24, 0, 0x758b84, 0.025)
      box(node, 0.11, 0.56, 0.10, prefix * 0.61, 0.68, -0.22, 0x758b84, 0.02)
    }
    for (const z of [-0.18, 0, 0.18]) box(node, 1.57, 0.11, 0.15, 0, 0.49, z, color, 0.035)
    for (const y of [0.72, 0.92]) box(node, 1.57, 0.15, 0.09, 0, y, -0.24, color, 0.035)
  }

  function busShelter(parent, stop) {
    const heading = Math.atan2(stop.roadX - stop.x, stop.roadZ - stop.z)
    const node = group(parent, stop.x, 0.10, stop.z, heading)
    box(node, 3.75, 0.15, 1.35, 0, 0, -0.22, 0xece5cf, 0.1)
    const support = 0x608a86
    for (const x of [-1.65, 1.65]) {
      box(node, 0.14, 2.04, 0.15, x, 1.03, -0.69, support, 0.03)
      box(node, 0.14, 2.04, 0.15, x, 1.03, 0.35, support, 0.03)
    }
    box(node, 3.56, 0.16, 1.40, 0, 2.09, -0.14, 0x619990, 0.08)
    box(node, 3.16, 0.86, 0.045, 0, 1.32, -0.69, 0xa9d1ca, 0, { kind: 'glass' })
    bench(node, 0, -0.32, 0, 0xe6b474)
    cylinder(node, 0.075, 2.15, 2.32, 1.08, 0.17, support)
    box(node, 0.61, 0.58, 0.1, 2.32, 2.09, 0.17, 0xf1bd66, 0.1)
    box(node, 0.36, 0.22, 0.04, 2.32, 2.13, 0.23, 0x566f75, 0.035)
    for (const dx of [-0.11, 0.11]) ellipsoid(node, 0.065, 0.065, 0.038, 2.32 + dx, 2.027, 0.25, 0xf4eddb)
  }

  function roof(parent, width, depth, y, rise, color) {
    const points = [
      -width/2, 0, -depth/2, width/2, 0, -depth/2, 0, rise, -depth/2,
      -width/2, 0, depth/2, width/2, 0, depth/2, 0, rise, depth/2,
    ]
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    shape.setIndex([3, 4, 5, 1, 0, 2, 0, 3, 5, 0, 5, 2, 4, 1, 2, 4, 2, 5, 0, 1, 4, 0, 4, 3])
    shape.computeVertexNormals()
    const sloped = shape.toNonIndexed()
    sloped.computeVertexNormals()
    const ridge = mesh(parent, sloped, color, 0, y, 0)
    box(parent, 0.20, 0.19, depth + 0.08, 0, y + rise, 0, vary(color, -0.04), 0.055)
    for (const x of [-width/2 + 0.13, width/2 - 0.13]) {
      box(parent, 0.27, 0.19, depth + 0.07, x, y + 0.02, 0, vary(color, -0.05), 0.04)
    }
    for (const z of [-depth/2 - 0.03, depth/2 + 0.03]) {
      beam(parent, point(-width/2, y, z), point(0, y + rise, z), 0.16, vary(color, -0.055))
      beam(parent, point(width/2, y, z), point(0, y + rise, z), 0.16, vary(color, -0.055))
    }
    for (let z = -depth/2 + 0.58; z < depth/2 - 0.26; z += 0.54) {
      beam(parent, point(-width/2 + 0.05, y + 0.08, z), point(0, y + rise + 0.055, z), 0.047, vary(color, 0.055))
      beam(parent, point(width/2 - 0.05, y + 0.08, z), point(0, y + rise + 0.055, z), 0.047, vary(color, 0.035))
    }
    return ridge
  }

  function window(parent, x, y, z, width, height, frame, glazing = 0x8aacb9, divisions = true) {
    box(parent, width + 0.16, height + 0.16, 0.17, x, y, z, frame, 0.08)
    box(parent, width, height, 0.06, x, y, z + 0.105, glazing, 0.05, { kind: 'window' })
    box(parent, width + 0.28, 0.105, 0.27, x, y - height/2 - 0.09, z + 0.05, frame, 0.03)
    if (divisions) {
      box(parent, 0.078, height, 0.048, x, y, z + 0.145, frame, 0.016)
      box(parent, width, 0.072, 0.048, x, y + height * 0.12, z + 0.145, frame, 0.016)
    }
    box(parent, width * 0.26, 0.042, 0.019, x - width * 0.23, y + height * 0.32, z + 0.146, 0xd6ecdc, 0.008)
  }

  function door(parent, x, z, width, height, color = 0x768da0, frame = 0xf2dfc1) {
    box(parent, width + 0.29, height + 0.19, 0.19, x, height/2 + 0.11, z, frame, 0.13)
    box(parent, width, height, 0.09, x, height/2 + 0.07, z + 0.12, color, 0.09)
    box(parent, width * 0.70, height * 0.46, 0.04, x, height * 0.68, z + 0.18, 0xacc9ce, 0.035, { kind: 'window' })
    box(parent, width * 0.70, 0.066, 0.032, x, height * 0.68, z + 0.21, frame, 0.014)
    ellipsoid(parent, 0.13, 0.13, 0.14, x + width/2 - 0.19, height * 0.44, z + 0.22, 0xedb34a)
    box(parent, width + 0.51, 0.15, 0.53, x, 0.11, z + 0.23, 0xb7a496, 0.05)
  }

  function sideWindows(parent, width, depth, floorYs, frame, glazing) {
    for (const dir of [-1, 1]) {
      const side = group(parent, dir * width/2, 0, 0, dir * Math.PI / 2)
      const columns = Math.max(2, Math.round(depth / 2.7))
      for (let i = 0; i < columns; i += 1) {
        const x = (i - (columns - 1) / 2) * (depth / (columns + 0.65))
        for (const y of floorYs) window(side, x, y, 0.01, Math.min(depth / (columns + 1) - 0.14, 1.1), 0.96, frame, glazing)
      }
    }
  }

  function wallShell(parent, width, depth, height, color, foundation = 0xd4c1a0) {
    box(parent, width + 0.64, 0.28, depth + 0.57, 0, 0.15, 0, foundation, 0.13)
    box(parent, width, height - 0.14, depth, 0, height/2 + 0.12, 0, color, 0.19)
    box(parent, width + 0.24, 0.20, depth + 0.24, 0, 0.43, 0, vary(color, -0.075), 0.058)
  }

  function awning(parent, width, z, y, color, accent = 0xfff5cf) {
    const canopy = group(parent, 0, y, z + 0.41)
    canopy.rotation.x = Math.PI / 12
    const segments = Math.max(3, Math.round(width / 0.55))
    for (let i = 0; i < segments; i += 1) {
      const x = (i + 0.5) * width / segments - width / 2
      const stripe = i % 2 === 0 ? color : accent
      box(canopy, width / segments + 0.015, 0.12, 1.08, x, 0, 0, stripe, 0.043)
      box(canopy, width / segments + 0.015, 0.25, 0.115, x, -0.095, 0.53, stripe, 0.035)
    }
  }

  function terrace(parent, x, z, hue) {
    const anchor = group(parent, x, 0.07, z)
    cylinder(anchor, 0.69, 0.13, 0, 0.63, 0, 0xc6986d)
    cylinder(anchor, 0.088, 1.63, 0, 0.84, 0, 0xd6b28d)
    const umbrella = geometry('umbrella', () => new THREE.ConeGeometry(1.08, 0.39, 8))
    mesh(anchor, umbrella, hue, 0, 1.69, 0)
    ellipsoid(anchor, 0.16, 0.16, 0.16, 0, 1.92, 0, 0xedcc88)
    for (const px of [-0.87, 0.87]) {
      box(anchor, 0.43, 0.14, 0.51, px, 0.4, 0, 0xc58e68, 0.05)
      for (const pz of [-0.18, 0.18]) {
        box(anchor, 0.07, 0.34, 0.06, px - 0.17, 0.19, pz, 0x617f7c, 0.02)
        box(anchor, 0.07, 0.34, 0.06, px + 0.17, 0.19, pz, 0x617f7c, 0.02)
      }
    }
  }

  function plantPot(parent, x, z, flowerColor = 0xf49e87) {
    cylinder(parent, 0.24, 0.40, x, 0.24, z, 0xcb8b69, {}, 0.31)
    cylinder(parent, 0.30, 0.083, x, 0.43, z, 0xd49371)
    ellipsoid(parent, 0.58, 0.50, 0.58, x, 0.68, z, 0x85ac70)
    for (const [dx, dz, y] of [[-0.18, -0.01, 0.81], [0.17, 0.13, 0.85], [0.02, -0.16, 0.89]]) {
      ellipsoid(parent, 0.22, 0.14, 0.19, x + dx, y, z + dz, flowerColor)
    }
  }

  function clock(parent, y, z, radius, color = 0xebd8aa) {
    const backing = cylinder(parent, radius + 0.11, 0.15, 0, y, z, 0x758c94)
    backing.rotation.x = Math.PI / 2
    const face = cylinder(parent, radius, 0.067, 0, y, z + 0.1, color)
    face.rotation.x = Math.PI / 2
    for (let i = 0; i < 4; i += 1) {
      const a = i * Math.PI / 2
      ellipsoid(parent, 0.06, 0.06, 0.04, Math.sin(a) * radius * 0.76, y + Math.cos(a) * radius * 0.76, z + 0.145, 0x6b7c84)
    }
    const long = box(parent, 0.066, radius * 0.75, 0.044, 0, y + radius * 0.28, z + 0.151, 0x5d7580, 0.02)
    long.rotation.z = 0.12
    long.userData.dynamic = true
    const short = box(parent, 0.065, radius * 0.55, 0.043, radius * 0.17, y - radius * 0.12, z + 0.157, 0x5d7580, 0.02)
    short.rotation.z = 1.05
    short.userData.dynamic = true
    animatedProps.push((elapsed, minute) => {
      // Both hands are anchored by the clock face, while step() owns town time.
      const handTime = Number.isFinite(minute) ? minute : 480
      const minuteAngle = (handTime % 60) / 60 * TAU
      const hourAngle = (handTime % 720) / 720 * TAU
      long.rotation.z = -minuteAngle
      long.position.x = Math.sin(minuteAngle) * radius * 0.28
      long.position.y = y + Math.cos(minuteAngle) * radius * 0.28
      short.rotation.z = -hourAngle
      short.position.x = Math.sin(hourAngle) * radius * 0.20
      short.position.y = y + Math.cos(hourAngle) * radius * 0.20
    })
  }

  function flag(parent, x, y, z, color) {
    cylinder(parent, 0.067, 2.6, x, y + 1.26, z, 0x81969c)
    ellipsoid(parent, 0.23, 0.23, 0.23, x, y + 2.58, z, 0xe9be73)
    const cloth = group(parent, x, y + 2.26, z, 0.25)
    for (let i = 0; i < 5; i += 1) {
      const bar = box(cloth, 0.28, 0.69, 0.07, i * 0.27 + 0.14, 0, Math.sin(i * 0.9) * 0.12, i % 2 ? vary(color, 0.02) : color, 0.014)
      bar.rotation.y = -Math.cos(i * 0.9) * 0.34
    }
  }

  function badge(parent, x, y, z, color, symbol) {
    const disk = cylinder(parent, 0.72, 0.20, x, y, z, color)
    disk.rotation.x = Math.PI / 2
    if (symbol === 'plus') {
      box(parent, 0.82, 0.26, 0.12, x, y, z + 0.13, 0xfff3df, 0.055)
      box(parent, 0.26, 0.82, 0.12, x, y, z + 0.14, 0xfff3df, 0.055)
    } else if (symbol === 'cup') {
      box(parent, 0.56, 0.40, 0.13, x - 0.05, y, z + 0.14, 0xfff3df, 0.09)
      const handle = geometry('cup-handle', () => new THREE.TorusGeometry(0.14, 0.042, 6, 13))
      mesh(parent, handle, 0xfff3df, x + 0.27, y + 0.02, z + 0.15)
      box(parent, 0.70, 0.065, 0.12, x, y - 0.27, z + 0.14, 0xfff3df, 0.026)
    } else if (symbol === 'book') {
      const left = box(parent, 0.31, 0.45, 0.13, x - 0.16, y, z + 0.13, 0xfff3df, 0.058)
      left.rotation.z = 0.15
      const right = box(parent, 0.31, 0.45, 0.13, x + 0.16, y, z + 0.13, 0xfff3df, 0.058)
      right.rotation.z = -0.15
    } else if (symbol === 'bread') {
      ellipsoid(parent, 0.80, 0.45, 0.15, x, y, z + 0.13, 0xffe2a5)
      for (const shift of [-0.21, 0, 0.21]) {
        const stripe = box(parent, 0.055, 0.19, 0.038, x + shift, y + 0.04, z + 0.22, 0xd39665, 0.014)
        stripe.rotation.z = 0.45
      }
    } else {
      box(parent, 0.078, 0.68, 0.11, x - 0.16, y - 0.045, z + 0.13, 0xfff3df, 0.025)
      box(parent, 0.28, 0.19, 0.11, x - 0.16, y + 0.18, z + 0.13, 0xfff3df, 0.05)
      box(parent, 0.078, 0.57, 0.11, x + 0.20, y - 0.075, z + 0.13, 0xfff3df, 0.025)
      ellipsoid(parent, 0.23, 0.33, 0.13, x + 0.20, y + 0.19, z + 0.13, 0xfff3df)
    }
  }

  function hospital(parent, w, d, primary, trim) {
    const h = 5.55
    wallShell(parent, w, d, h, primary, 0xd3c9b3)
    box(parent, w + 0.38, 0.21, d + 0.4, 0, 3.04, 0, 0xf8eddd, 0.08)
    box(parent, w + 0.49, 0.29, d + 0.44, 0, h + 0.13, 0, trim, 0.10)
    box(parent, w - 0.43, 0.14, d - 0.43, 0, h + 0.30, 0, 0xe9c6ad, 0.056)
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 2; i += 1) {
        for (const y of [1.72, 4.08]) window(parent, sign * (w * 0.20 + i * w * 0.16), y, d/2, w * 0.123, 1.27, 0xf6e9dc, 0x7fb5ba)
      }
      box(parent, 0.19, h - 0.10, 0.19, sign*(w/2 - 0.07), h/2, d/2 + 0.04, 0xe69d89, 0.04)
    }
    sideWindows(parent, w, d, [1.72, 4.08], 0xf6e9dc, 0x86b5bf)
    box(parent, w * 0.26, 3.44, 0.90, 0, 1.79, d/2 + 0.09, 0xefe3d7, 0.15)
    door(parent, 0, d/2 + 0.58, Math.min(w * 0.21, 2.0), 2.16, 0x699aaa)
    box(parent, w * 0.34, 0.21, 1.43, 0, 2.54, d/2 + 0.73, 0x88babb, 0.09)
    badge(parent, 0, 4.30, d/2 + 0.25, 0xe47970, 'plus')
    for (const x of [-w*0.33, w*0.33]) plantPot(parent, x, d/2 + 0.9, 0xe58f88)
    const hvac = group(parent, w/3.75, h + 0.31, -d * 0.19)
    box(hvac, 1.65, 0.63, 1.22, 0, 0.33, 0, 0xe4e5dc, 0.09)
    for (let i = 0; i < 5; i += 1) box(hvac, 0.10, 0.04, 0.73, (i - 2) * 0.23, 0.665, 0, 0x9fadaa, 0.02)
    box(parent, 2.15, 0.075, 1.89, -w*0.24, h + 0.39, -d*0.16, 0x839d9f, 0.07)
    for (const [x, width, depth] of [[-w*0.24, 0.16, 1.08], [-w*0.24, 0.75, 0.15]]) {
      box(parent, width, 0.04, depth, x, h + 0.44, -d*0.16, 0xffead7, 0.018)
    }
  }

  function school(parent, w, d, primary, trim) {
    const h = 4.58
    wallShell(parent, w, d, h, primary, 0xd2bd94)
    box(parent, w + 0.15, 0.19, d + 0.18, 0, 2.42, 0, 0xf5d28d, 0.058)
    roof(parent, w + 0.75, d + 0.65, h, 2.15, trim)
    for (const sign of [-1, 1]) {
      for (const x of [w*0.23, w*0.38]) {
        for (const y of [1.35, 3.26]) window(parent, sign*x, y, d/2, w * 0.106, 0.97, 0xffefc5, 0x83b1bc)
      }
    }
    sideWindows(parent, w, d, [1.34, 3.26], 0xffefc5, 0x87adb5)
    const tower = group(parent, 0, 0, d*0.32)
    box(tower, w * 0.27, 5.07, d*0.43, 0, 2.53, 0, 0xf0c781, 0.15)
    box(tower, w * 0.31, 0.24, d*0.47, 0, 5.07, 0, 0xeab873, 0.08)
    roof(tower, w*0.32, d*0.49, 5.19, 1.2, vary(trim, -0.015))
    door(tower, 0, d*0.218, Math.min(w*0.16, 1.94), 2.12, 0x798d9a, 0xffebbb)
    clock(tower, 3.99, d*0.218 + 0.145, 0.54, 0xf6e7bd)
    flag(parent, -w*0.425, 0.13, d/2 + 1.45, 0xe69b6b)
    for (const x of [-w*0.29, w*0.29]) plantPot(parent, x, d/2 + 1.03, 0xf1bb6d)
  }

  function townHall(parent, w, d, primary, trim) {
    const h = 4.9
    wallShell(parent, w, d, h, primary, 0xc4b9a9)
    roof(parent, w + 0.70, d + 0.61, h, 1.95, trim)
    for (const x of [-w*0.37, w*0.37]) for (const y of [1.46, 3.49]) window(parent, x, y, d/2, w*0.16, 1.11, 0xedebdc, 0x8bb3ba)
    sideWindows(parent, w, d, [1.46, 3.48], 0xebe7dc, 0x92b7c2)
    const front = group(parent, 0, 0, d/2 + 0.65)
    box(front, w*0.57, 0.21, 2.02, 0, 0.16, 0.20, 0xc4b9a9, 0.09)
    box(front, w*0.51, 0.21, 1.54, 0, 0.29, 0.07, 0xd8cbb5, 0.08)
    for (const nx of [-0.24, -0.08, 0.08, 0.24]) {
      cylinder(front, 0.19, 3.22, w*nx, 1.91, 0.6, 0xf8ead2, {}, 0.15)
      box(front, 0.43, 0.19, 0.47, w*nx, 0.41, 0.6, 0xe8d5ba, 0.045)
      box(front, 0.42, 0.23, 0.44, w*nx, 3.53, 0.6, 0xefe0c7, 0.042)
    }
    box(front, w*0.58, 0.26, 1.73, 0, 3.74, 0.08, 0xeee1c9, 0.045)
    roof(front, w*0.61, 1.84, 3.88, 0.82, vary(trim, 0.015))
    door(parent, 0, d/2 + 0.055, Math.min(w*0.24, 1.8), 2.43, 0x72849a)
    const cupola = group(parent, 0, 6.20, -d * 0.11)
    box(cupola, 2.22, 1.85, 2.05, 0, 0.55, 0, 0xf4e4c8, 0.10)
    roof(cupola, 2.47, 2.33, 1.52, 1.11, vary(trim, -0.04))
    clock(cupola, 0.63, 1.085, 0.50)
    flag(cupola, 0, 2.53, -0.06, 0xe1a579)
    for (const x of [-w*0.44, w*0.44]) plantPot(parent, x, d/2 + 0.87, 0xffd08d)
  }

  function shop(parent, w, d, primary, trim, type) {
    const h = type === 'library' ? 4.32 : 3.55
    const library = type === 'library'
    const badgeColor = { cafe: 0xa97561, restaurant: 0xca7858, bakery: 0xdc9c5f, library: 0x72a38a }[type]
    const symbol = { cafe: 'cup', restaurant: 'meal', bakery: 'bread', library: 'book' }[type]
    wallShell(parent, w, d, h, primary)
    roof(parent, w + 0.68, d + 0.56, h, library ? 1.62 : 1.73, trim)
    const bump = group(parent, w * 0.19, h + 0.7, -d * 0.24)
    box(bump, 0.63, 1.22, 0.65, 0, 0.60, 0, vary(primary, -0.15), 0.07)
    box(bump, 0.84, 0.18, 0.84, 0, 1.23, 0, vary(trim, -0.075), 0.065)
    sideWindows(parent, w, d, [1.73], 0xf3e8d1, 0x8eb3b3)
    door(parent, 0, d/2 + 0.035, 1.42, 2.2, vary(trim, -0.055))
    for (const side of [-1, 1]) {
      window(parent, side*w*0.30, 1.76, d/2, w*0.19, 1.32, 0xffefd6, 0x8cb5b9)
      plantPot(parent, side*w*0.41, d/2 + 0.68, side === -1 ? 0xf8b578 : 0xe29c9a)
    }
    const rear = group(parent, 0, 0, -d/2, Math.PI)
    for (const x of [-w*0.29, 0, w*0.29]) window(rear, x, 1.62, 0.035, w*0.17, 1.15, 0xf4e3c8, 0x8aafb1)
    if (library) {
      box(parent, w * 0.79, 0.20, 0.23, 0, 3.01, d/2 + 0.034, 0xf4e3c8, 0.045)
      badge(parent, 0, 4.23, d/2 + 0.27, badgeColor, symbol)
      bench(parent, w*0.28, d/2+1.05)
    } else {
      const width = w * 0.84
      awning(parent, width, d/2 + 0.12, 2.7, badgeColor)
      if (type !== 'cafe') awning(rear, width * 0.87, 0.085, 2.57, badgeColor)
      badge(parent, 0, 3.64, d/2+0.38, badgeColor, symbol)
      badge(rear, 0, 3.57, 0.31, badgeColor, symbol)
      if (type === 'restaurant') {
        terrace(parent, w*0.32, -d/2 - 1.21, 0xf9cc76)
        terrace(parent, -w*0.31, -d/2 - 1.25, 0xed976d)
      } else if (type === 'cafe') {
        terrace(parent, -w*0.32, d/2 + 1.17, 0xe5ad80)
      }
    }
  }

  function fence(parent, x1, z1, x2, z2, shade, low = false) {
    const interval = Math.hypot(x2 - x1, z2 - z1)
    const pieces = Math.ceil(interval / 1.23)
    const post = low ? 0.69 : 0.95
    const rotation = Math.atan2(z2 - z1, x2 - x1)
    const line = group(parent, x1, 0.02, z1, -rotation)
    box(line, interval, 0.095, 0.11, interval/2, post*0.64, 0, shade, 0.024)
    box(line, interval, 0.105, 0.11, interval/2, post*0.27, 0, shade, 0.025)
    for (let i = 0; i <= pieces; i += 1) {
      box(line, 0.12, post, 0.15, i/pieces*interval, post/2, 0, shade, 0.035)
    }
  }

  function residence(parent, w, d, primary, trim, index) {
    const h = 2.72 + index % 3 * 0.26
    const walls = w * 0.79
    const houseDepth = d * 0.77
    wallShell(parent, walls, houseDepth, h, primary)
    roof(parent, walls + 0.69, houseDepth + 0.54, h, 1.45 + index % 3 * 0.16, trim)
    door(parent, -walls*0.22, houseDepth/2, 1.27, 1.87, vary(trim, -0.065))
    window(parent, walls*0.22, 1.56, houseDepth/2, walls*0.25, 1.09, 0xffe9cb, 0x9cbdbe)
    sideWindows(parent, walls, houseDepth, [1.66], 0xf6e3ca, 0x96b7b3)
    const rear = group(parent, 0, 0, -houseDepth/2, Math.PI)
    for (const x of [-walls*0.23, walls*0.23]) window(rear, x, 1.56, 0.025, walls*0.20, 0.95, 0xffe9cb, 0x96b7b3)
    const dormer = group(parent, 0, 0, houseDepth/2+0.15)
    window(dormer, 0, h + 0.49, 0.04, 0.63, 0.56, 0xf4dfc2, 0x9fc4c4)
    box(parent, 0.61, 1.39, 0.69, walls * 0.25, h+1.0, -houseDepth*0.21, 0xb88168, 0.078)
    box(parent, 0.84, 0.19, 0.87, walls * 0.25, h+1.71, -houseDepth*0.21, 0xaa765f, 0.059)
    const frontZ = houseDepth/2 + 0.62
    box(parent, 1.24, 0.065, 1.37, -walls*0.22, 0.065, frontZ, 0xe5d1b5, 0.057, { shadow: false })
    for (const x of [-walls * 0.41, walls * 0.36]) plantPot(parent, x, houseDepth/2 + 0.65, index % 2 ? 0xf6bb72 : 0xe6a3a8)
    if (index % 2) fence(parent, -w/2 + 0.16, -d/2, -w/2 + 0.16, d/2 + 0.33, 0xf2e4c5, true)
    else fence(parent, w/2 - 0.16, -d/2, w/2 - 0.16, d/2 + 0.33, 0xf2e4c5, true)
    const mailbox = group(parent, walls*0.23, 0.02, d/2 + 0.24)
    box(mailbox, 0.11, 0.76, 0.13, 0, 0.39, 0, 0xa5846b, 0.034)
    box(mailbox, 0.39, 0.36, 0.33, 0, 0.85, 0, vary(trim, 0.085), 0.09)
    box(mailbox, 0.17, 0.032, 0.032, 0, 0.92, 0.18, 0x5e7777, 0.009)
  }

  function market(parent, w, d) {
    box(parent, w, 0.13, d, 0, 0.02, 0, 0xe8d9b6, 0.16, { shadow: false })
    const shades = [0xe8aa6e, 0x79aa8c, 0xe68f7e, 0x86afb8]
    const centers = [[-w*0.255, -d*0.23], [w*0.255, -d*0.23], [-w*0.255, d*0.23], [w*0.255, d*0.23]]
    for (const [index, [x, z]] of centers.entries()) {
      const stall = group(parent, x, 0.12, z, index < 2 ? 0 : Math.PI)
      const width = w * 0.32
      for (const px of [-width*0.45, width*0.45]) {
        for (const pz of [-1.03, 0.64]) box(stall, 0.15, 2.42, 0.16, px, 1.21, pz, 0xad8464, 0.036)
      }
      box(stall, width + 0.04, 0.92, 1.25, 0, 0.47, 0, 0xb98965, 0.079)
      box(stall, width + 0.16, 0.15, 1.44, 0, 0.96, 0.04, 0xd09f70, 0.048)
      const canopy = group(stall, 0, 2.38, -0.15)
      canopy.rotation.x = 0.13
      for (let i = 0; i < 8; i += 1) {
        const stripe = i % 2 ? 0xf8ebca : shades[index]
        const px = (i - 3.5) * width / 7.1
        box(canopy, width/7 + 0.02, 0.12, 2.39, px, 0, 0, stripe, 0.04)
        box(canopy, width/7 + 0.02, 0.27, 0.10, px, -0.09, 1.18, stripe, 0.036)
      }
      for (let i = 0; i < 18; i += 1) {
        const color = [0xf2b559, 0xe88f75, 0x91ac6b, 0xe2ce70][(index + i % 3) % 4]
        const px = -width*0.40 + (i % 9) * width*0.10
        const pz = i < 9 ? 0.29 : -0.22
        ellipsoid(stall, 0.28, 0.27, 0.28, px, 1.16, pz, color)
      }
    }
    for (const x of [-w/2 + 0.35, w/2 - 0.35]) plantPot(parent, x, d/2+0.03)
    const bunting = [0xeaa96f, 0x89a883, 0xe48f81, 0x7fadb9]
    for (let i = 0; i < 13; i += 1) {
      const x = -w * 0.45 + i*w*0.075
      const triangle = geometry('bunting', () => new THREE.ConeGeometry(0.19, 0.42, 3))
      const node = mesh(parent, triangle, bunting[i % 4], x, 2.7 + (x/w) ** 2 * 1.78, d*0.49)
      node.rotation.z = Math.PI
    }
    for (const x of [-w * 0.465, w * 0.465]) cylinder(parent, 0.073, 3.21, x, 1.6, d*0.49, 0xad8865)
  }

  function construction(parent, w, d, primary, trim) {
    box(parent, w + 0.13, 0.13, d + 0.16, 0, 0.031, 0, primary, 0.16, { shadow: false })
    const bright = 0xe2ab60
    const dark = 0xb8874e
    for (const side of [-1, 1]) fence(parent, side*w/2, -d/2, side*w/2, d/2, 0xd0ac75, true)
    fence(parent, -w/2, -d/2, w/2, -d/2, 0xd0ac75, true)
    for (const i of [-2, -1, 1, 2]) {
      box(parent, 0.57, 0.82, 0.16, i*w*0.19, 0.48, d/2-0.03, trim, 0.037)
      const stripe = box(parent, 0.50, 0.11, 0.045, i*w*0.19, 0.47, d/2 + 0.08, 0xf8e5c2, 0.015)
      stripe.rotation.z = 0.57
    }
    const build = group(parent, -w*0.16, 0.07, -d*0.1)
    const floorW = w * 0.46
    const floorD = d * 0.52
    for (const y of [0.26, 2.65]) box(build, floorW+0.27, 0.29, floorD+0.24, 0, y, 0, 0xbda99b, 0.06)
    for (const x of [-floorW/2+0.23, 0, floorW/2-0.23]) {
      for (const z of [-floorD/2+0.23, floorD/2-0.23]) {
        box(build, 0.36, 4.47, 0.36, x, 2.53, z, 0xc4a68b, 0.045)
        box(build, 0.15, 0.35, 0.16, x, 4.84, z, 0x9e8d81, 0.025)
      }
      for (const z of [-floorD/2+0.23, floorD/2-0.23]) {
        box(build, floorW, 0.24, 0.27, 0, 4.55, z, 0xc7af97, 0.04)
      }
      box(build, 0.27, 0.24, floorD, x, 4.55, 0, 0xc5ac91, 0.04)
    }
    const bricks = [0xc19676, 0xc98f70, 0xd6ad88]
    for (let i = 0; i < 15; i += 1) {
      const tape = i % 5
      const row = Math.floor(i/5)
      box(build, 0.60, 0.27, 0.30, tape*0.62 - 1.24 + (row%2)*0.17, 2.98 + row*0.27, -floorD/2+0.3, bricks[i % 3], 0.036)
    }
    const crane = group(parent, w*0.29, 0.06, -d*0.25, -0.40)
    box(crane, 2.2, 0.40, 2.1, 0, 0.24, 0, 0xba9d83, 0.07)
    const mastH = 7.95
    for (const x of [-0.41, 0.41]) for (const z of [-0.41, 0.41]) box(crane, 0.13, mastH, 0.13, x, mastH/2 + 0.42, z, bright, 0.024)
    for (let y = 0.69; y < mastH - 0.1; y += 0.92) {
      for (const z of [-0.41, 0.41]) {
        beam(crane, point(-0.44, y, z), point(0.44, y, z), 0.091, bright)
        beam(crane, point(-0.42, y, z), point(0.42, y + 0.94, z), 0.097, dark)
      }
      for (const x of [-0.41, 0.41]) {
        beam(crane, point(x, y, -0.42), point(x, y, 0.42), 0.091, bright)
        beam(crane, point(x, y, -0.42), point(x, y + 0.94, 0.42), 0.097, dark)
      }
    }
    const craneHead = group(crane, 0, mastH + 0.26, 0)
    box(craneHead, 1.29, 0.83, 0.86, 0.50, 0.0, 0.21, 0xeaad5d, 0.10)
    for (const z of [-0.26, 0.26]) {
      for (const y of [0.19, 0.81]) beam(craneHead, point(-7.18, y, z), point(2.06, y, z), 0.136, bright)
      for (let x = -7.16; x < 1.90; x += 0.71) {
        beam(craneHead, point(x, 0.19, z), point(x, 0.81, z), 0.086, dark)
        beam(craneHead, point(x, 0.19, z), point(x+0.65, 0.81, z), 0.084, dark)
      }
    }
    box(craneHead, 1.47, 0.59, 0.65, 1.33, -0.10, 0, 0x9f8d7d, 0.055)
    const lift = group(craneHead, -6.05, 0.1, 0)
    lift.userData.dynamic = true
    box(lift, 0.06, 3.20, 0.058, 0, -1.6, 0, 0x85817b)
    box(lift, 1.18, 0.40, 0.93, 0, -3.29, 0, 0xbb8a69, 0.06)
    animatedProps.push((elapsed) => { lift.position.x = -5.50 + Math.sin(elapsed * 0.31) * 0.58 })
    const logs = group(parent, w*0.21, 0.07, d*0.33, -0.10)
    for (let i = 0; i < 5; i += 1) {
      const log = cylinder(logs, 0.102, 1.93, 0, 0.16 + Math.floor(i / 3)*0.20, (i % 3)*0.22, 0xaa886e)
      log.rotation.z = Math.PI/2
    }
  }

  function fountain(parent, x, z, radius, tall = true) {
    cylinder(parent, radius + 0.27, 0.155, x, 0.12, z, 0xd2c5aa)
    cylinder(parent, radius + 0.15, 0.35, x, 0.29, z, 0xdad1bb)
    cylinder(parent, radius - 0.12, 0.10, x, 0.469, z, 0x80c5c9)
    const ringShape = geometry(`fountain-ring/${radius}`, () => new THREE.TorusGeometry(radius + 0.01, 0.122, 8, 24))
    const lip = mesh(parent, ringShape, 0xe8dec7, x, 0.44, z)
    lip.rotation.x = -Math.PI/2
    if (tall) {
      cylinder(parent, 0.32, 0.89, x, 0.89, z, 0xe5d8ba, {}, 0.24)
      cylinder(parent, 0.77, 0.19, x, 1.27, z, 0xece2c8)
      cylinder(parent, 0.61, 0.035, x, 1.39, z, 0x8dcbd1)
      cylinder(parent, 0.068, 0.43, x, 1.58, z, 0x9bd6d0, { shadow: false })
      ellipsoid(parent, 0.19, 0.17, 0.19, x, 1.84, z, 0xd5eddf, { shadow: false })
      for (let i = 0; i < 5; i += 1) {
        const angle = (i + 0.3) * TAU / 5
        const curve = new THREE.QuadraticBezierCurve3(point(x, 1.6, z), point(x+Math.cos(angle)*0.5, 1.73, z+Math.sin(angle)*0.5), point(x+Math.cos(angle)*radius*0.69, 0.49, z+Math.sin(angle)*radius*0.69))
        mesh(parent, new THREE.TubeGeometry(curve, 9, 0.038, 5, false), 0xc4ebe4, 0, 0, 0, { shadow: false })
      }
    }
  }

  function tree(parent, x, z, size = 1, kind = 0) {
    const node = group(parent, x, 0.02, z, paint() * TAU)
    node.scale.setScalar(size)
    const bark = kind === 3 ? 0xc2ab95 : 0xa78a68
    cylinder(node, 0.18, 2.38, 0, 1.17, 0, bark, {}, 0.108)
    if (kind === 1) {
      const pine = geometry('pine', () => new THREE.ConeGeometry(1.22, 2.26, 9))
      for (const [i, color] of [0x7ea37c, 0x94b682, 0xa9c58a].entries()) {
        const canopy = mesh(node, pine, color, 0, 1.93+i*0.57, 0)
        canopy.scale.setScalar(1.12 - i*0.19)
      }
      return
    }
    const hues = [
      [0x84aa76, 0x98ba82, 0xa9c58b],
      null,
      [0xdca2a8, 0xe9b0b2, 0xf1c0bc],
      [0x80a591, 0x8faf96, 0x9bbfa0],
      [0xb5bc68, 0xc3c777, 0xcdd18a],
    ][kind]
    beam(node, point(0, 1.42, 0), point(0.63, 2.14, 0.1), 0.14, bark)
    beam(node, point(0, 1.54, 0), point(-0.55, 2.26, 0.30), 0.12, bark)
    ellipsoid(node, 2.16, 2.19, 1.95, 0, 2.66, 0, hues[0])
    ellipsoid(node, 1.55, 1.63, 1.72, -0.61, 2.41, 0.19, hues[1])
    ellipsoid(node, 1.52, 1.54, 1.55, 0.65, 2.58, -0.07, hues[1])
    ellipsoid(node, 1.46, 1.29, 1.39, -0.21, 3.31, -0.13, hues[2])
    if (kind === 2 || kind === 4) {
      for (const [dx, dy, dz] of [[-0.63, 2.61, 0.81], [0.56, 2.83, 0.56], [-0.11, 3.73, -0.25], [0.41, 3.15, -0.44]]) {
        ellipsoid(node, 0.32, 0.24, 0.32, dx, dy, dz, hues[2])
      }
    }
  }

  function flowerBed(parent, x, z, count, colorOne, colorTwo, width = 2.1, depth = 1.0) {
    ellipsoid(parent, width + 0.43, 0.09, depth + 0.32, x, 0.037, z, 0x9dad73, { shadow: false })
    for (let i = 0; i < count; i += 1) {
      const dx = (paint() - 0.5) * width
      const dz = (paint() - 0.5) * depth
      const height = 0.25 + paint() * 0.26
      box(parent, 0.039, height, 0.04, x+dx, height/2, z+dz, 0x809965, 0, { shadow: false })
      ellipsoid(parent, 0.16, 0.10, 0.10, x+dx-0.067, height*0.38, z+dz, 0x8bac70, { shadow: false })
      ellipsoid(parent, 0.22, 0.135, 0.20, x+dx, height+0.02, z+dz, i % 3 === 0 ? colorTwo : colorOne, { shadow: false })
    }
  }

  function path(parent, positions, width, color, y = 0.045) {
    for (let i = 1; i < positions.length; i += 1) {
      const [ax, az] = positions[i-1]
      const [bx, bz] = positions[i]
      const node = box(parent, width, 0.042, Math.hypot(bx - ax, bz - az) + width*0.53, (ax+bx)/2, y, (az+bz)/2, color, 0.01, { shadow: false })
      node.rotation.y = Math.atan2(bx - ax, bz - az)
      cylinder(parent, width*0.49, 0.044, bx, y + 0.001, bz, color, { shadow: false })
    }
  }

  function playground(parent, x, z) {
    const play = group(parent, x, 0.07, z, -0.08)
    ellipsoid(play, 6.20, 0.16, 4.9, 0.27, 0.02, 0.14, 0xd4bd90, { shadow: false })
    const swing = group(play, -1.24, 0, -0.2)
    for (const x of [-1.05, 1.05]) {
      for (const z of [-0.61, 0.61]) beam(swing, point(x, 0.15, z), point(x, 2.47, 0), 0.16, 0xc58c6c)
    }
    beam(swing, point(-1.20, 2.45, 0), point(1.21, 2.45, 0), 0.19, 0xe3a77b)
    for (const x of [-0.49, 0.49]) {
      const seat = group(swing, x, 2.37, 0)
      seat.userData.dynamic = true
      for (const dx of [-0.2, 0.2]) box(seat, 0.028, 1.61, 0.028, dx, -0.8, 0, 0x858687)
      box(seat, 0.57, 0.10, 0.4, 0, -1.62, 0, 0xe29876, 0.035)
      animatedProps.push(elapsed => { seat.rotation.x = Math.sin(elapsed*1.2 + x) * 0.09 })
    }
    const slide = group(play, 1.53, 0, 0.18, -0.24)
    for (const x of [-0.40, 0.40]) {
      beam(slide, point(x, 0.13, -1.11), point(x, 1.7, -0.4), 0.10, 0xce8c6c)
      beam(slide, point(x, 0.13, 0.30), point(x, 1.71, 0.28), 0.11, 0xce8c6c)
    }
    for (let i = 0; i < 5; i += 1) {
      box(slide, 0.79, 0.08, 0.13, 0, 0.28 + i*0.29, -0.99+i*0.13, 0xc38a69, 0.023)
    }
    box(slide, 0.92, 0.16, 0.74, 0, 1.69, -0.12, 0xc99369, 0.051)
    const ramp = box(slide, 0.83, 0.15, 2.32, 0, 0.94, 0.91, 0x83b3b2, 0.052)
    ramp.rotation.x = 0.70
    const flap = box(slide, 0.84, 0.13, 0.67, 0, 0.16, 1.96, 0x83b3b2, 0.05)
    flap.rotation.x = 0.11
  }

  function pond(parent, x, z) {
    const rock = 0xcbcbad
    ellipsoid(parent, 5.47, 0.145, 3.15, x, 0.025, z, rock, { shadow: false })
    ellipsoid(parent, 5.15, 0.151, 2.83, x, 0.033, z, 0x82c1c2, { shadow: false })
    for (const [dx, dz] of [[1.60, 0.52], [-1.76, -0.62], [0.57, -0.81], [-0.28, 0.85]]) {
      ellipsoid(parent, 0.53, 0.032, 0.33, x+dx, 0.128, z+dz, 0x8eb482, { shadow: false })
      ellipsoid(parent, 0.14, 0.073, 0.14, x+dx-0.04, 0.17, z+dz, 0xefb0aa, { shadow: false })
    }
    for (const dx of [-1.07, -0.43, 0.71]) {
      ellipsoid(parent, 0.69, 0.013, 0.080, x+dx, 0.118, z+dx*0.18, 0xc6e4da, { shadow: false })
    }
  }

  function park(parent, place) {
    const { width: w, depth: d } = place
    box(parent, w, 0.10, d, 0, 0.023, 0, 0xa9c78b, 0.16, { shadow: false })
    const [mainTrail, sideTrail] = parkTrails(place)
    path(parent, mainTrail, 1.36, 0xe7d8b3, 0.094)
    path(parent, sideTrail.slice(1), 1.05, 0xe9d9b6, 0.093)
    pond(parent, -w*0.26, -d*0.02)
    playground(parent, w*0.16, -d*0.21)
    fountain(parent, -w*0.18, d*0.32, 1.17, false)
    for (const [x, z, size, kind] of [
      [-w*0.43,-d*0.39,1.19,2], [w*0.38,-d*0.37,1.12,0], [w*0.39,d*0.34,1.30,3],
      [-w*0.39,d*0.27,0.91,1], [-w*0.39,d*0.37,1.06,0], [-w*0.07,-d*0.37,1.01,4],
    ]) tree(parent, x, z, size, kind)
    for (const [x, z, angle] of [[-w*0.27,d*0.16,Math.PI], [w*0.19,d*0.26,-2.75], [-w*0.26,-d*0.20,0.42]]) {
      bench(parent, x, z, angle)
    }
    for (const [x, z, one, two] of [
      [-w*0.27,d*0.43,0xe3a3aa,0xecc479], [w*0.19,d*0.43,0xd99da6,0xf2d285],
      [-w*0.37,d*0.035,0xf0c779,0xf6e3af], [w*0.40,-d*0.14,0xe6a5a2,0xf2c58d],
    ]) flowerBed(parent, x, z, 10, one, two)
  }

  function plaza(parent, w, d) {
    box(parent, w, 0.15, d, 0, 0.035, 0, 0xe6dabf, 0.19, { shadow: false })
    for (let x = -w/2 + 0.8; x < w/2 - 0.4; x += 0.84) {
      for (let z = -d/2 + 0.66; z < d/2 - 0.3; z += 0.84) {
        const tile = paint()
        box(parent, 0.79, 0.019, 0.79, x, 0.12, z, tile < 0.3 ? 0xdfd0b5 : tile < 0.8 ? 0xe9ddc3 : 0xe4d7b8, 0.012, { shadow: false })
      }
    }
    fountain(parent, 0, -0.20, Math.min(w, d)*0.22)
    for (const [x, z, direction] of [[-w*0.35,0,Math.PI/2], [w*0.34,0,-Math.PI/2], [0,-d*0.36,0]]) {
      bench(parent, x, z, direction, 0xbb9972)
    }
    for (const x of [-w*0.41, w*0.41]) {
      for (const z of [-d*0.35, d*0.33]) {
        ellipsoid(parent, 1.71, 0.14, 1.38, x, 0.13, z, 0xc4af8e)
        flowerBed(parent, x, z, 9, 0xe5a38a, 0xf0cc80, 1.14, 0.71)
      }
    }
  }

  function garden(parent, w, d) {
    box(parent, w, 0.10, d, 0, 0.022, 0, 0xa6bf81, 0.14, { shadow: false })
    path(parent, [[0,d*0.5], [0,-d*0.39]], 0.85, 0xd3c29a, 0.085)
    for (const x of [-w*0.22, w*0.22]) {
      for (const z of [-d*0.23,d*0.205]) {
        box(parent, w*0.28, 0.32, d*0.28, x, 0.235, z, 0xbc9872, 0.065)
        box(parent, w*0.248, 0.063, d*0.245, x, 0.427, z, 0x967e66, 0.03)
        for (let i = 0; i < 9; i += 1) {
          const dx = ((i%3)-1) * w*0.076
          const dz = (Math.floor(i/3)-1) * d*0.077
          if (z > 0) {
            ellipsoid(parent, 0.47, 0.39, 0.40, x+dx, 0.617, z+dz, x < 0 ? 0xa1ba6d : 0x779e6d)
            ellipsoid(parent, 0.21, 0.14, 0.19, x+dx, 0.77, z+dz, x < 0 ? 0xcfaf61 : 0xe0a379)
          } else {
            for (const offset of [-0.1, 0.1]) {
              const leaf = ellipsoid(parent, 0.27, 0.38, 0.21, x+dx + offset, 0.61, z+dz, x < 0 ? 0x92af70 : 0x85a878)
              leaf.rotation.z = offset*4
            }
          }
        }
      }
    }
    fence(parent, -w/2 + 0.19, -d/2 +0.19, w/2 - 0.19, -d/2 + 0.19, 0xd4b98a, true)
    for (const x of [-w*0.46, w*0.46]) fence(parent, x, -d*0.47, x, d*0.42, 0xd4b98a, true)
    tree(parent, w*0.40, -d*0.34, 0.8, 4)
    bench(parent, -w*0.32, d*0.39, 0.38)
  }

  function entryPath(parent, place) {
    const { entrance, roadAccess, heading } = place
    const dx = roadAccess.x - entrance.x
    const dz = roadAccess.z - entrance.z
    const distance = Math.hypot(dx, dz)
    if (distance <= 3.9) return
    const factor = (distance - 3.79) / distance
    path(parent, [
      [entrance.x - Math.sin(heading)*0.47, entrance.z - Math.cos(heading)*0.47],
      [entrance.x + dx*factor, entrance.z + dz*factor],
    ], place.type === 'home' ? 0.78 : 1.47, 0xe5d8b8)
  }

  function workingFarm(parent, place) {
    const { width: w, depth: d, color, trim, features } = place
    box(parent, w, 0.17, d, 0, 0.035, 0, color, 0.22)
    fence(parent, -w * 0.47, -d * 0.47, w * 0.47, -d * 0.47, 0xcfb38b, true)
    for (const x of [-w * 0.47, w * 0.47]) fence(parent, x, -d * 0.47, x, d * 0.44, 0xcfb38b, true)
    path(parent, [[0, d * 0.48], [0, -d * 0.39]], 2.15, 0xdfc79a, 0.15)
    if (features === 'field') {
      for (const side of [-1, 1]) for (let row = 0; row < 7; row++) {
        const x = side * (w * 0.11 + row * w * 0.044)
        box(parent, w * 0.034, 0.22, d * 0.77, x, 0.19, -0.1, side === -1 ? 0x9c7954 : 0x826b4d, 0.10)
        for (let tuft = 0; tuft < 8; tuft++) {
          box(parent, w * 0.021, 0.43 + (tuft % 3) * 0.12, d * 0.068, x, 0.50, d * (-0.34 + tuft * 0.094),
            side === -1 ? (tuft % 3 ? 0xc6ae5f : 0xd6ba69) : 0x769d58, 0.10)
        }
      }
    } else if (features === 'orchard') {
      for (let z = 0; z < 3; z++) for (let x = 0; x < 6; x++) {
        const px = (x - 2.5) * w * 0.148
        const pz = (z - 1) * d * 0.27
        tree(parent, px, pz, 0.85 + (x % 3) * 0.07, 1)
        ellipsoid(parent, 0.46, 0.43, 0.43, px + 0.64, 2.35, pz + 0.25, (x + z) % 2 ? 0xdc905c : 0xc36d57)
      }
    } else if (features === 'greenhouse') {
      for (const x of [-w * 0.28, -w * 0.12, w * 0.12, w * 0.28]) {
        const tunnel = group(parent, x, 0.12, -d * 0.025)
        box(tunnel, w * 0.121, 1.6, d * 0.76, 0, 0.8, 0, 0xb8d5bd, 0.20)
        roof(tunnel, w * 0.135, d * 0.78, 1.63, 0.97, 0xcee5cc)
        for (const z of [-d * 0.30, 0, d * 0.30]) box(tunnel, w * 0.132, 0.14, 0.14, 0, 1.65, z, 0xf0efe3, 0.03)
        door(tunnel, 0, d * 0.382, 1.22, 1.47, 0x729c84)
      }
    } else if (features === 'fish') {
      for (const x of [-w * 0.25, w * 0.25]) for (const z of [-d * 0.23, d * 0.23]) {
        box(parent, w * 0.40, 0.72, d * 0.34, x, 0.40, z, 0xb8c6aa, 0.46)
        box(parent, w * 0.35, 0.13, d * 0.28, x, 0.79, z, 0x69aeb1, 0.35)
        for (const ripple of [-1, 1]) box(parent, w * 0.14, 0.02, 0.08, x + ripple * 0.24, 0.864, z + ripple * 0.42, 0xa3cbbe, 0.05)
      }
    } else {
      const shed = group(parent, -w * 0.24, 0.16, -d * 0.18)
      wallShell(shed, w * 0.35, d * 0.49, 2.8, 0xf0dfb9)
      roof(shed, w * 0.38, d * 0.54, 2.84, 1.23, trim)
      door(shed, 0, d * 0.245, 2.15, 2.2, 0x8d694f)
      const chicken = features === 'poultry'
      for (let index = 0; index < (chicken ? 9 : 5); index++) {
        const x = w * (0.14 + index % 3 * 0.083)
        const z = d * (-0.26 + Math.floor(index / 3) * 0.23)
        const body = chicken ? 0xffebd3 : place.id === 'dairy_south' ? 0xf2e7d3 : 0xdd9d8a
        const size = chicken ? 0.62 : 1.4
        ellipsoid(parent, size, size * 0.64, size * 0.72, x, 0.30 + size * 0.29, z, body)
        ellipsoid(parent, size * 0.49, size * 0.45, size * 0.46, x + size * 0.46, 0.46 + size * 0.32, z, chicken ? 0xf6ca7f : body)
      }
    }
  }

  function decorateGround(parent) {
    const kinds = [0, 0, 3, 0, 1, 4, 3, 2, 1, 0]
    const allPlaces = Object.values(places)
    const bareAreas = openGround.filter(area => area.use === 'quarry' || area.use === 'reserved' || places[area.site].agriculture)
    let planted = 0
    function clear(x, z, margin) {
      if (x > shoreWest(z) - 1.8 && x < shoreEast(z) + 1.8) return false
      if (bareAreas.some(area => includesPoint(area, x, z))) return false
      if (allPlaces.some(place => {
        const cx = x-place.x
        const cz = z-place.z
        const cos = Math.cos(place.heading)
        const sin = Math.sin(place.heading)
        return Math.abs(cx*cos-cz*sin) < place.width/2 + margin && Math.abs(cx*sin+cz*cos) < place.depth/2 + margin
      })) return false
      return !roadSegments.some(({ from, to, width, axis }) => {
        if (axis === 'x') return x > from.x - 1.1 && x < to.x + 1.1 && Math.abs(z-from.z) < width/2 + 1.36
        return z > from.z - 1.1 && z < to.z + 1.1 && Math.abs(x-from.x) < width/2 + 1.36
      })
    }
    for (let x = worldBounds.minX + 11; x < worldBounds.maxX - 12; x += 28) {
      for (let z = worldBounds.minZ + 9; z < worldBounds.maxZ - 7; z += 29) {
        const px = x + (paint() - 0.5) * 23
        const pz = z + (paint() - 0.5) * 24
        const district = districtAt(px, pz)
        if (paint() > (district === 'greenbelt' ? 0.62 : 0.21) || !clear(px, pz, 2.2)) continue
        const kind = kinds[planted % kinds.length]
        const size = 0.86 + paint()*1.02
        tree(parent, px, pz, size, kind)
        planted += 1
        if (paint() < 0.38) {
          for (let i = 0; i < 2; i += 1) {
            const bx = px + 0.75 + i*0.35
            const bz = pz - 0.71 + i*0.33
            ellipsoid(parent, 1.01, 0.65, 0.91, bx, 0.31, bz, i === 1 ? 0x96b77d : 0x89ac76)
          }
        }
      }
    }
    for (const area of openGround.filter(area => ['woodland', 'park'].includes(area.use))) {
      const spacing = area.hectares > 1 ? 16 : 7.5
      for (let x = area.left + 3; x < area.right - 2; x += spacing) for (let z = area.top + 3; z < area.bottom - 2; z += spacing) {
        const px = x + paint() * 6, pz = z + paint() * 6
        if (!includesPoint(area, px, pz) || !clear(px, pz, 1.7)) continue
        if (area.site === 'estuary_city_park' && Math.abs(px - (area.left + area.right) / 2) < 169
          && Math.abs(pz - (area.top + area.bottom) / 2 + 23) < 82) continue
        if (paint() < 0.74) tree(parent, px, pz, 0.9 + paint() * 0.94, kinds[planted++ % kinds.length])
      }
    }
    for (let z = worldBounds.minZ + 7; z < worldBounds.maxZ - 5; z += 19) {
      const x = shoreEast(z) + 2.4 + paint()*1.5
      if (clear(x, z, 1.8)) tree(parent, x, z, 0.61 + paint()*0.56, kinds[planted++ % kinds.length])
    }
    for (let i = 0; i < 270; i += 1) {
      const x = -180 + paint() * 283
      const z = -105 + paint() * 215
      if (!clear(x, z, 1.0)) continue
      const type = paint()
      if (type < 0.16) {
        flowerBed(parent, x, z, 4, type < 0.08 ? 0xe7a29b : 0xecc777, 0xeee1a4, 0.75, 0.44)
      } else {
        const color = type > 0.55 ? 0xa4bf83 : 0x9dbb7c
        for (let j = -1; j <= 1; j += 1) {
          const blade = ellipsoid(parent, 0.08, 0.23 + paint()*0.17, 0.09, x+j*0.12, 0.13, z-j*0.095, color, { shadow: false })
          blade.rotation.z = -j*0.41
        }
      }
    }
  }

  function apartment(parent, place) {
    const { width: w, depth: d, color, trim } = place
    const storeys = place.planned ? 4 : 2 + (Number.parseInt(place.id.at(-1), 10) || 0) % 2
    const height = 2.6 * storeys
    wallShell(parent, w, d, height, color)
    const crown = vary(trim, -0.025)
    box(parent, w + 0.34, 0.24, d + 0.34, 0, height + 0.13, 0, crown, 0.085)
    if (storeys <= 2) roof(parent, w + 0.6, d + 0.45, height + 0.25, 1.32, trim)
    else {
      for (const x of [-w * 0.36, w * 0.36]) box(parent, 2.1, 0.52, 1.5, x, height + 0.48, -d * 0.21, 0x98a8a3, 0.13)
      box(parent, w * 0.8, 0.26, 0.3, 0, height + 0.38, d / 2, trim, 0.05)
    }
    const frame = vary(color, 0.12)
    const columns = [-0.35, -0.17, 0.17, 0.35]
    for (let floor = 0; floor < storeys; floor += 1) {
      for (const column of columns) {
        const x = w * column
        window(parent, x, 1.77 + 2.6 * floor, d / 2, 1.28, 1.12, frame, 0x90afb6, false)
      }
      for (const side of [-1, 1]) {
        const facade = group(parent, side * w / 2, 0, 0, side * Math.PI / 2)
        for (const col of [-0.24, 0.24]) window(facade, d * col, 1.77 + 2.6 * floor, 0, 1.04, 0.91, frame, 0xa2b5b0, false)
      }
    }
    door(parent, 0, d / 2, 1.31, 2.16, trim, frame)
    awning(parent, 2.1, d / 2, 2.45, trim)
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - 0.9)
      box(parent, 1.4, 0.29, 0.68, x, 0.17, d / 2 + 0.56, 0xbc9b7a, 0.09)
      ellipsoid(parent, 1.26, 0.72, 0.62, x, 0.52, d / 2 + 0.57, 0x8bb275)
    }
  }

  function cityBuilding(parent, place) {
    const { width, depth, floors, color, trim } = place
    const height = floors * 2.75
    const w = width * 0.85, d = depth * 0.86
    const offices = place.type === 'office'
    const glass = offices ? 0x85a6ad : 0x8baaa4
    box(parent, width, 0.19, depth, 0, 0.09, 0, 0xd5d1bb)
    box(parent, w, height, d, 0, height / 2, 0, color)
    box(parent, w + 0.6, 0.63, d + 0.6, 0, height + 0.26, 0, trim)
    box(parent, w * 0.38, 1.24, d * 0.36, -w * 0.14, height + 0.82, -d * 0.11, vary(color, -0.08))
    for (let floor = 0; floor < floors; floor++) {
      const y = 1.72 + floor * 2.75
      for (const sign of [-1, 1]) {
        box(parent, w * 0.82, offices ? 1.7 : 1.2, 0.12, 0, y, sign * (d / 2 + 0.03), glass, 0, { shadow: false })
        box(parent, 0.12, 1.2, d * 0.78, sign * (w / 2 + 0.03), y, 0, glass, 0, { shadow: false })
      }
    }
    for (const x of [-w * 0.23, 0, w * 0.23]) for (const sign of [-1, 1]) {
      box(parent, 0.42, height, 0.17, x, height / 2, sign * (d / 2 + 0.082), color, 0, { shadow: false })
    }
    door(parent, 0, d / 2 + 0.2, 1.85, 2.35, trim)
    awning(parent, 3.0, d / 2 + 0.2, 2.54, trim)
  }

  function woodland(parent, place) {
    const { width: w, depth: d } = place
    box(parent, w, 0.12, d, 0, 0.063, 0, 0xb0cd90, 0.24, { shadow: false })
    const lake = group(parent, 1.45, 0.015, -2.2)
    lake.scale.set(2.35, 1, 2.38)
    pond(lake, 0, 0)
    path(parent, parkTrails(place)[0], 1.43, 0xe0cc9f, 0.151)
    for (const [x, z, size, variety] of [
      [-12, -11, 1.48, 0], [-10.7, -9.3, 1.16, 1], [-12.6, 8.6, 1.22, 3], [-13, 4.5, 1.27, 2], [-9.9, 10, 1.28, 1],
      [12, -9.4, 1.39, 0], [12.65, -4, 1.3, 0], [11.7, 4.9, 1.23, 2], [11.2, 11, 1.2, 0], [7.8, -11.8, 1.25, 4],
      [-6, -11.8, 1.05, 4], [-4.1, 11.2, 1.05, 2],
    ]) tree(parent, x, z, size, variety)
    for (const [x, z, angle] of [[-8.4, 4.95, Math.PI * 0.65], [5.7, -7.2, 0.14], [8.1, 4.6, Math.PI * 0.5]]) bench(parent, x, z, angle)
    const deck = group(parent, 5, 0.23, 2)
    for (let index = 0; index < 10; index += 1) {
      box(deck, 3.4, 0.12, 0.34, 0, 0, index * 0.34 - 1.2, index % 2 ? 0xcca278 : 0xb68c6a, 0.025)
    }
    playground(parent, -5.4, 10.2)
    fence(parent, -3.2, -3.4, -4.0, 0, 0xc7a783)
  }

  function productionLot(parent, place) {
    const { width: w, depth: d } = place
    const field = place.production
    const clay = field === 'quarry' ? 0xc9b99f : field === 'solar' ? 0xbfd1ad : 0xa6bb80
    box(parent, w, 0.14, d, 0, 0.028, 0, clay, 0.12, { shadow: false })
    path(parent, [[0, d / 2], [0, 0], [-w / 2 + 1.2, -d / 2 + 2]], 1.42, 0xe2d1ac, 0.13)
    if (field === 'farm') {
      for (const x of [-0.37, -0.23, 0.16, 0.3]) {
        box(parent, 2.26, 0.17, d * 0.73, x * w, 0.13, 0, 0x946c50, 0.1)
        for (let z = -d * 0.30; z < d * 0.34; z += 1.19) {
          for (const dx of [-0.55, 0.5]) ellipsoid(parent, 0.60, 0.43, 0.48, x * w + dx, 0.38, z, x < 0 ? 0x759d61 : 0x95a453)
        }
      }
      box(parent, 3.6, 1.85, 3.1, w * 0.37, 0.94, -d * 0.29, 0xe4dcc0, 0.08)
      roof(group(parent, w * 0.37, 0, -d * 0.29), 3.9, 3.3, 1.94, 0.8, 0xa46e52)
      box(parent, 4.1, 0.17, d * 0.61, w * 0.25, 1.65, 0.17, 0xb5dad0, 0.12)
      for (const x of [w * 0.17, w * 0.33]) for (const z of [-d * 0.26, d * 0.30]) {
        box(parent, 0.11, 1.55, 0.11, x, 0.82, z, 0x8bb3a6)
      }
    } else if (field === 'forest') {
      for (const x of [-0.39, -0.24, 0.16, 0.30, 0.41]) {
        for (const z of [-0.35, -0.09, 0.17, 0.36]) tree(parent, x * w, z * d, 0.87 + paint() * 0.42, paint() > 0.3 ? 1 : 3)
      }
      for (let i = 0; i < 5; i += 1) {
        const trunk = cylinder(parent, 0.16, 2.05, w * 0.28, 0.21 + (i % 2) * 0.29, d * 0.38 + Math.floor(i / 2) * 0.31, 0xa17a57)
        trunk.rotation.z = Math.PI / 2
      }
    } else if (field === 'quarry') {
      box(parent, w * 0.54, 0.22, d * 0.68, w * 0.12, 0.11, -d * 0.06, 0xa69e93, 0.12)
      for (const [x, z, height] of [[-0.31, -0.19, 1.5], [-0.29, 0.24, 1.1], [0.41, -0.3, 1.8], [0.32, 0.16, 1.1]]) {
        for (let i = 0; i < 7; i += 1) ellipsoid(parent, 1.2 + paint(), height * (0.4 + paint()), 0.8 + paint(),
          x * w + (paint() - 0.5) * 3.3, 0.43 + paint() * 0.30, z * d + (paint() - 0.5) * 3, 0x8c877a)
      }
    } else if (field === 'solar') {
      for (const x of [-0.35, -0.17, 0.15, 0.34]) {
        for (const z of [-0.26, 0.16]) {
          const panel = group(parent, x * w, 0.90, z * d)
          panel.rotation.x = -0.28
          box(panel, 3.13, 0.13, 3.0, 0, 0, 0, 0x596e7a, 0.03)
          for (const cx of [-0.99, 0, 0.99]) {
            for (const cz of [-0.95, 0, 0.95]) box(panel, 0.94, 0.038, 0.90, cx, 0.078, cz, 0x365d82, 0.02)
          }
          box(parent, 0.2, 0.92, 0.22, x * w, 0.51, z * d, 0x72818a, 0.03)
        }
      }
    }
  }

  function serviceBuilding(node, place) {
    if (place.floors) {
      cityBuilding(node, place)
      return
    }
    if (place.production && place.production !== 'materials') {
      productionLot(node, place)
      return
    }
    const { width, depth, color, trim, type } = place
    const args = [node, width, depth, color, trim]
    switch (type) {
      case 'hospital': hospital(...args); break
      case 'school': school(...args); break
      case 'townhall': townHall(...args); break
      case 'construction': construction(...args); break
      case 'factory':
      case 'freight':
      case 'fire':
      case 'research': {
        const hall = type === 'factory' || type === 'freight'
        const height = hall ? 5.2 : 4.8
        box(node, width + 0.24, 0.14, depth + 0.25, 0, 0.034, 0, 0xd9d0b8, 0.11)
        wallShell(node, width * 0.94, depth * 0.9, height, color)
        if (hall) roof(node, width * 0.97, depth * 0.95, height + 0.12, 1.78, trim)
        else box(node, width * 0.96, 0.31, depth * 0.94, 0, height + 0.13, 0, trim, 0.12)
        for (const x of [-width * 0.31, 0, width * 0.31]) {
          if (type === 'research') {
            box(node, 3.12, 1.79, 0.19, x, height * 0.61, depth * 0.456, 0xe4e4cf, 0.04)
            box(node, 2.89, 1.57, 0.12, x, height * 0.61, depth * 0.462, 0xa0bec0, 0.035)
          } else {
            door(node, x, depth * 0.455, Math.min(3.78, width * 0.17), 2.95, type === 'fire' ? 0xb56855 : 0x809495)
            box(node, 3.18, 0.21, 0.9, x, 3.17, depth * 0.45, trim, 0.055)
          }
        }
        for (const x of [-0.34, 0.34]) {
          box(node, 2.58, 0.68, 1.97, x * width, height + (hall ? 0.7 : 0.6), -depth * 0.22, 0x9daea8, 0.09)
        }
        if (type === 'freight') {
          for (const [x, z] of [[-0.42, -0.29], [0.42, -0.29], [0.34, 0.05]]) {
            box(node, 1.71, 0.82, 2.12, x * width, 0.53, z * depth, 0xc59864, 0.04)
          }
        } else if (type === 'factory') cylinder(node, 0.43, 3.95, width * 0.34, 6.3, -depth * 0.32, 0x918f85)
        else if (type === 'research') {
          cylinder(node, 0.15, 3.3, width * 0.22, height + 1.75, -depth * 0.27, 0xa5a9ac)
          for (const y of [5.93, 6.62, 7.1]) box(node, 1.7, 0.11, 0.22, width * 0.22, y, -depth * 0.27, 0x8d98aa)
        } else {
          box(node, 2.3, 1.2, 0.12, 0, 3.91, depth * 0.456, 0xebd5bd, 0.03)
          box(node, 0.93, 0.28, 0.15, 0, 3.91, depth * 0.46, 0xa85449, 0.02)
          box(node, 0.28, 0.93, 0.15, 0, 3.91, depth * 0.46, 0xa85449, 0.02)
        }
        break
      }
      case 'port': {
        box(node, width, 0.23, depth, 0, 0.08, 0, 0xc6c0ad, 0.14)
        const office = group(node, 3.9, 0.1, 1.6)
        wallShell(office, 10, 6.2, 3.05, color)
        box(office, 10.5, 0.38, 6.6, 0, 3.22, 0, trim, 0.14)
        door(office, 0, 3.12, 2.3, 2.51, 0x768f94)
        for (const x of [-9, -5, -1]) {
          cylinder(node, 1.43, 2.8, x, 1.55, -5.4, 0x9db0b4)
          cylinder(node, 1.34, 0.28, x, 3.08, -5.4, 0xe4dcca)
        }
        for (const [x, z, tint] of [[-8, 4, 0xcb855a], [-4, 4, 0x76a498], [-7, 7, 0xcaac5f], [9, -6, 0x6e91aa]]) {
          box(node, 3.5, 1.76, 2.12, x, 1.04, z, tint, 0.08)
        }
        break
      }
      case 'substation': {
        box(node, width, 0.18, depth, 0, 0.07, 0, 0xb4bbac, 0.11)
        for (const x of [-width * 0.27, 0, width * 0.27]) {
          box(node, 4.0, 2.23, 4.22, x, 1.2, -1.3, 0x788e97, 0.21)
          box(node, 4.3, 0.33, 4.38, x, 2.34, -1.3, trim, 0.08)
          for (const side of [-1, 0, 1]) {
            cylinder(node, 0.31, 1.65, x + side * 0.98, 3.15, -1.2, 0xc4c7af)
            for (const level of [2.64, 2.96, 3.28, 3.6]) cylinder(node, 0.38, 0.11, x + side * 0.98, level, -1.2, 0x6c8986)
          }
        }
        fence(node, -width * 0.47, depth * 0.42, width * 0.47, depth * 0.42, 0x97a99f)
        break
      }
      case 'servers': {
        box(node, width, 0.24, depth, 0, 0.08, 0, 0xd5d1c1, 0.14)
        wallShell(node, width * 0.86, depth * 0.83, 5.8, color)
        box(node, width * 0.9, 0.41, depth * 0.87, 0, 5.94, 0, trim, 0.1)
        for (const x of [-5.7, 0, 5.7]) {
          box(node, 4.1, 0.74, 4.1, x, 6.49, -1.2, 0xc4d3d1, 0.11)
          for (const z of [-2.2, 0]) cylinder(node, 1.12, 0.18, x, 6.95, z, 0x637d81)
          box(node, 3.51, 1.85, 0.12, x, 3.61, depth * 0.419, 0x7499ab, 0.07, { kind: 'window' })
        }
        door(node, 0, depth * 0.418, 2.53, 2.89, 0x617c8c)
        break
      }
      case 'battery': {
        box(node, width, 0.17, depth, 0, 0.07, 0, 0xd9d3bd, 0.11)
        for (const x of [-width * 0.31, 0, width * 0.31]) {
          box(node, 3.2, 2.6, depth * 0.57, x, 1.43, -0.65, 0xcedde1, 0.11)
          box(node, 3.3, 0.31, depth * 0.59, x, 2.72, -0.65, 0x628394, 0.045)
          for (const stripe of [-1, 0, 1]) box(node, 0.23, 1.45, 0.13, x + stripe * 0.6, 1.35, depth * 0.29 - 0.61, 0x7c9395)
        }
        fence(node, -width * 0.47, -depth * 0.46, width * 0.47, -depth * 0.46, 0x94a299)
        break
      }
      case 'wind': {
        box(node, width, 0.7, depth, 0, 0.14, 0, 0x9eb87c, 0.59)
        for (const x of [-width * 0.29, 0, width * 0.29]) {
          const z = x === 0 ? -depth * 0.19 : depth * 0.21
          cylinder(node, 0.62, 9.0, x, 4.9, z, 0xe1e8df, {}, 0.45)
          box(node, 1.9, 0.87, 1.94, x, 9.04, z, 0xf1eee2, 0.23)
          const rotor = group(node, x, 9.08, z + 1.15)
          for (const angle of [0.23, 2.32, 4.42]) {
            const blade = group(rotor, 0, 0, 0)
            blade.rotation.z = angle
            box(blade, 0.51, 3.88, 0.18, 0, 2.08, 0, 0xf3f3e5, 0.17)
          }
          ellipsoid(rotor, 0.73, 0.73, 0.42, 0, 0, 0.16, 0x70958e)
        }
        break
      }
      case 'intake':
      case 'hydro':
      case 'sewage':
      case 'biogas':
      case 'recycling': {
        box(node, width, 0.14, depth, 0, 0.04, 0, type === 'recycling' ? 0xb7bea0 : 0xd0ceb5, 0.1)
        const half = type === 'intake' ? 0.63 : 0.52
        const base = group(node, -width * 0.23, 0, 0.13)
        wallShell(base, width * half, depth * 0.69, 2.8, color)
        roof(base, width * half + 0.41, depth * 0.74, 2.87, 0.9, trim)
        door(base, 0, depth * 0.352, 1.8, 2.07, 0x829687)
        if (type === 'intake') {
          cylinder(node, 1.05, 2, width * 0.27, 1.03, -depth * 0.06, 0x72a1a5)
        } else if (type === 'recycling') {
          for (const z of [-depth * 0.25, depth * 0.14]) {
            box(node, width * 0.36, 0.97, depth * 0.29, width * 0.24, 0.55, z, 0x91a27e, 0.08)
          }
        } else if (type === 'hydro') {
          box(node, width * 0.38, 0.41, depth * 0.76, width * 0.24, 0.24, 0, 0x73aeba, 0.09)
          for (const z of [-depth * 0.22, depth * 0.22]) box(node, width * 0.38, 0.14, 0.47, width * 0.24, 0.47, z, 0xd5eae3)
        } else {
          for (const z of [-depth * 0.21, depth * 0.23]) {
            const radius = Math.min(width * 0.15, depth * 0.19)
            cylinder(node, radius, type === 'biogas' ? 2.6 : 0.97, width * 0.23, type === 'biogas' ? 1.42 : 0.54, z, 0x839b87)
            cylinder(node, radius * 0.86, 0.17, width * 0.23, type === 'biogas' ? 2.8 : 1.1, z, type === 'biogas' ? 0xb7ca9c : 0x76aeb0)
          }
        }
        break
      }
      case 'workshop':
      case 'utility': {
        wallShell(node, width, depth, 3.7, color)
        roof(node, width + 0.4, depth + 0.52, 3.83, 1.28, trim)
        for (const col of [-1, 1]) door(node, col * 3, depth / 2, 2.6, 2.5, 0x7e9296)
        if (type === 'utility') {
          const x = -width / 2 + 1.1
          const z = -depth / 2 + 0.9
          cylinder(node, 1.17, 6.55, x, 3.4, z, 0x6e949b, {}, 0.29)
          cylinder(node, 2.17, 1.8, x, 6.34, z, 0x88b1b8)
          ellipsoid(node, 4.4, 1.23, 4.4, x, 7.15, z, 0xa7c5bf)
        }
        break
      }
      case 'nursery':
      case 'care':
      case 'restaurant':
      case 'cafe':
      case 'bakery':
      case 'library': shop(...args, ['nursery', 'care'].includes(type) ? 'library' : type); break
      case 'market':
        if (place.sheltered) shop(...args, 'library')
        else market(...args)
        break
      case 'garden': garden(...args); break
      case 'farm': workingFarm(node, place); break
      case 'park':
        if (place.features === 'woodland') woodland(node, place)
        else if (place.features === 'wetland') {
          box(node, width, 0.13, depth, 0, 0.01, 0, 0x99b97c, 0.16)
          for (const x of [-width * 0.25, width * 0.24]) {
            box(node, width * 0.38, 0.19, depth * 0.58, x, 0.076, -depth * 0.04, 0x639599, 0.17)
            for (const z of [-depth * 0.30, depth * 0.33]) tree(node, x, z, 0.83, 2)
          }
          path(node, [[0, depth / 2], [0, -depth * 0.41], [-width * 0.42, -depth * 0.41]], 1.08, 0xded6b4, 0.12)
        }
        else park(node, place)
        break
      case 'plaza': plaza(...args); break
      case 'home':
        if (place.apartments) apartment(node, place)
        else residence(...args, Number(place.id.slice(-2)))
        break
    }
  }

  function buildPlaces(parent) {
    for (const place of Object.values(places)) {
      const { x, z, width, depth, heading, type } = place
      const node = group(parent, x, 0.045, z, heading)
      entryPath(parent, place)
      if (place.planned) {
        node.userData.dynamic = true
        node.visible = false
        const parcel = group(parent, x, 0, z, heading)
        parcel.userData.dynamic = true
        box(parcel, width + 0.65, 0.12, depth + 0.5, 0, 0.083, 0, 0xd3c18f, 0.18)
        const staging = group(parcel)
        construction(staging, width, depth, '#ddc397', '#db9f45')
        staging.visible = false
        plannedModels.set(place.id, { node, parcel, staging })
      }
      serviceBuilding(node, place)
      const upgrade = group(parent, x, 0.085, z, heading)
      upgrade.userData.dynamic = true
      upgrade.visible = false
      const banner = box(upgrade, 0.8, 2.9, 0.12, width * 0.46, 1.55, depth / 2 + 0.61, 0x72ad8d, 0.04)
      banner.rotation.y = 0.07
      box(upgrade, 1.21, 0.11, 0.26, width * 0.46, 3.03, depth / 2 + 0.61, 0xe0c7a0, 0.035)
      upgradeModels.set(place.id, upgrade)
      const open = ['garden', 'plaza', 'park'].includes(type)
      const tall = place.floors ? place.floors * 2.75 + 0.6 : place.apartments ? 8.2 : 4.6
      const pick = new THREE.Mesh(new THREE.BoxGeometry(width, open ? 0.3 : tall, depth), new THREE.MeshBasicMaterial({ visible: false }))
      pick.position.set(x, open ? 0.16 : tall / 2, z)
      pick.rotation.y = heading
      pick.userData.placeId = place.id
      scene.add(pick)
      placePicks.push(pick)
    }
  }

  function mergeStatic(layer, build) {
    const source = group(layer)
    const buckets = new Map()
    build(source)
    source.updateWorldMatrix(true, true)
    const chosen = []
    source.traverse(node => {
      if (!node.isMesh) return
      for (let parent = node; parent !== source; parent = parent.parent) {
        if (parent.userData.dynamic) return
      }
      const { castShadow, receiveShadow, material: paintMaterial } = node
      const tint = paintMaterial.userData.kind === 'paint' && !paintMaterial.transparent ? paintMaterial.color : null
      const mergedMaterial = tint ? groundPaint : paintMaterial
      const key = `${mergedMaterial.uuid}/${castShadow}/${receiveShadow}`
      if (!buckets.has(key)) buckets.set(key, { castShadow, receiveShadow, material: mergedMaterial, parts: [] })
      const shape = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone()
      for (const attribute of Object.keys(shape.attributes)) {
        if (attribute !== 'position' && attribute !== 'normal') shape.deleteAttribute(attribute)
      }
      shape.applyMatrix4(node.matrixWorld)
      if (tint) {
        const colors = new Float32Array(shape.attributes.position.count * 3)
        for (let index = 0; index < colors.length; index += 3) {
          colors[index] = tint.r
          colors[index + 1] = tint.g
          colors[index + 2] = tint.b
        }
        shape.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      }
      buckets.get(key).parts.push(shape)
      chosen.push(node)
    })
    for (const batch of buckets.values()) {
      const shape = mergeGeometries(batch.parts)
      const node = new THREE.Mesh(shape, batch.material)
      node.castShadow = batch.castShadow
      node.receiveShadow = batch.receiveShadow
      layer.add(node)
      for (const piece of batch.parts) piece.dispose()
    }
    for (const node of chosen) node.removeFromParent()
  }

  function buildLightPools() {
    const textureCanvas = document.createElement('canvas')
    textureCanvas.width = 64
    textureCanvas.height = 64
    const context = textureCanvas.getContext('2d')
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255, 214, 153, 0.53)')
    gradient.addColorStop(0.32, 'rgba(255, 214, 153, 0.28)')
    gradient.addColorStop(1, 'rgba(255, 214, 153, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
    const texture = new THREE.CanvasTexture(textureCanvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const source = new THREE.MeshBasicMaterial({
      map: texture, opacity: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    const pools = group(layers.roads)
    const shape = new THREE.PlaneGeometry(4.8, 4.8)
    const bulbs = []
    for (const [x, z] of streetLights) {
      const pool = mesh(pools, shape, source, x, 0.178, z, { shadow: false, receive: false })
      pool.rotation.x = -Math.PI/2
      const nearby = Object.values(places).reduce((best, place) =>
        Math.hypot(place.x - x, place.z - z) < Math.hypot(best.x - x, best.z - z) ? place : best)
      bulbs.push({ pool, at: nearby.id })
    }
    pools.visible = false
    return { pools, source, texture, bulbs }
  }

  const networkObjects = new Map()
  const wireColors = {
    water: new THREE.MeshBasicMaterial({ color: 0x237fb7, depthTest: false }),
    power: new THREE.MeshBasicMaterial({ color: 0xdbb345, depthTest: false }),
    tie: new THREE.MeshBasicMaterial({ color: 0xe59343, depthTest: false }),
    sewer: new THREE.MeshBasicMaterial({ color: 0x795b92, depthTest: false }),
    reuse: new THREE.MeshBasicMaterial({ color: 0x42a790, depthTest: false }),
    fault: new THREE.MeshBasicMaterial({ color: 0xd9533b, depthTest: false }),
  }
  const wire = new THREE.BoxGeometry(1, 1, 1)
  function traceNetwork(overlay, points, offset, thickness, tone, order) {
    const segments = []
    for (let index = 1; index < points.length; index++) {
      const from = points[index - 1]
      const to = points[index]
      const length = Math.hypot(to.x - from.x, to.z - from.z)
      if (length < 0.01) continue
      const segment = wire.clone().scale(thickness, 0.13, length + 0.37)
        .rotateY(Math.atan2(to.x - from.x, to.z - from.z))
        .translate((from.x + to.x) / 2 + offset, 0.30, (from.z + to.z) / 2 + offset)
      segments.push(segment)
    }
    if (!segments.length) return null
    const mesh = new THREE.Mesh(mergeGeometries(segments), wireColors[tone])
    segments.forEach(segment => segment.dispose())
    mesh.renderOrder = order
    overlay.add(mesh)
    return mesh
  }
  for (const kind of ['water', 'power']) {
    const overlay = layers[kind + '-network']
    overlay.visible = false
    const offset = kind === 'water' ? -0.56 : 0.56
    for (const line of utilityLines[kind]) {
      const color = line.tier === 'tie' ? 'tie' : kind
      const mesh = traceNetwork(overlay, line.points, line.tier === 'tie' ? 1.2 : offset, line.tier === 'main' ? 0.69 : 0.82, color, kind === 'water' ? 8 : 9)
      if (mesh) networkObjects.set(line.id, { color, mesh })
    }
  }
  layers['sewer-network'].visible = false
  for (const line of sewerRoutes) traceNetwork(layers['sewer-network'], line.points, -1.22, 0.65, line.kind, 7)
  wire.dispose()

  mergeStatic(layers.ground, buildTerrain)
  mergeStatic(layers.roads, buildRoads)
  mergeStatic(layers.buildings, buildPlaces)
  mergeStatic(layers.plants, decorateGround)
  buildLandUse()

  const parkPlace = places.park
  const parkExtension = group(layers.buildings, parkPlace.x, 0.045, parkPlace.z, parkPlace.heading)
  path(parkExtension, [[-7.62, -4.93], [-7.80, 1.97], [-6.25, 3.06], [0, 3.06]], 1.05, 0xe7d8b3, 0.098)
  fence(parkExtension, -8.30, -4.4, -8.30, 1.75, 0xc3a481, true)
  parkExtension.visible = false
  const routeMarkers = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.20, 0.20, 0.035, 8),
    new THREE.MeshBasicMaterial({ color: 0x51c196 }),
    160,
  )
  routeMarkers.frustumCulled = false
  routeMarkers.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  routeMarkers.count = 0
  layers.focus.add(routeMarkers)
  const routeMarker = new THREE.Matrix4()

  function showRoute(resident, pose) {
    routeMarkers.count = 0
    if (!layers.residents.visible || !resident?.trip || !['walk', 'car'].includes(resident.mode)) return
    const { points, index } = resident.trip
    const gap = 1.65
    let nextMarker = gap
    let from = pose ?? resident
    for (let waypoint = index; waypoint < points.length; waypoint += 1) {
      const to = points[waypoint]
      const length = Math.hypot(to.x - from.x, to.z - from.z)
      while (nextMarker < length && routeMarkers.count < routeMarkers.instanceMatrix.count) {
        const progress = nextMarker / length
        routeMarker.makeTranslation(
          THREE.MathUtils.lerp(from.x, to.x, progress),
          0.19,
          THREE.MathUtils.lerp(from.z, to.z, progress),
        )
        routeMarkers.setMatrixAt(routeMarkers.count, routeMarker)
        routeMarkers.count += 1
        nextMarker += gap
      }
      nextMarker -= length
      from = to
    }
    routeMarkers.instanceMatrix.needsUpdate = true
  }
  const streetlightPools = buildLightPools()
  for (const [key, paintMaterial] of materials) {
    if (key.endsWith('/window') || key.endsWith('/lamp')) lamplight.push({ paintMaterial, light: key.endsWith('/lamp') })
  }

  const residentPicks = []
  const residentTools = {
    construction: 'hammer',
    hospital: 'medical',
    school: 'book',
    library: 'book',
    restaurant: 'tray',
    cafe: 'tray',
    bakery: 'tray',
    market: 'crate',
    townhall: 'clipboard',
  }
  const siteWork = person => person.activityKind === 'project' && person.action?.projectType === 'build'
  const residentSignature = person => person.kind + person.work + person.hair + String(siteWork(person))

  function buildResidentTool(body, rightArm, workplace, siteTool) {
    const tool = siteTool ?? residentTools[workplace] ?? ({
      health: 'medical', school: 'book', nursery: 'book', care: 'medical', library: 'book',
      meal: 'tray', market: 'crate', repair: 'hammer', civic: 'clipboard', park: 'clipboard',
      food: 'crate', forestry: 'hammer', mining: 'hammer', energy: 'clipboard', order: 'clipboard',
    })[places[workplace]?.service]
    if (!tool) return null
    const model = tool === 'hammer'
      ? group(rightArm, 0, -0.53, 0.11)
      : group(body, 0, 1.12, 0.64)
    switch (tool) {
      case 'hammer':
        cylinder(model, 0.065, 0.65, 0, -0.20, 0, 0xcf8a42)
        box(model, 0.49, 0.23, 0.26, 0, -0.51, 0, 0x526678, 0.035)
        box(model, 0.14, 0.27, 0.24, -0.23, -0.51, 0, 0x9ca8ad, 0.035)
        break
      case 'medical':
        box(model, 0.92, 0.53, 0.34, 0, 0, 0, 0xfff1d8, 0.09)
        box(model, 0.36, 0.12, 0.09, 0, 0.31, 0, 0x77868a, 0.031)
        box(model, 0.12, 0.34, 0.055, 0, 0, 0.18, 0xd95550, 0.018)
        box(model, 0.34, 0.12, 0.055, 0, 0, 0.184, 0xd95550, 0.018)
        break
      case 'book':
        box(model, 1.00, 0.09, 0.63, 0, -0.03, 0, 0x446489, 0.025)
        for (const side of [-1, 1]) {
          const page = box(model, 0.46, 0.09, 0.56, side*0.242, 0.028, 0, 0xffefd3, 0.026)
          page.rotation.z = side*0.19
          box(model, 0.28, 0.019, 0.052, side*0.24, 0.094, -0.08, 0xc7977c, 0.006)
        }
        break
      case 'tray':
        ellipsoid(model, 1.14, 0.12, 0.74, 0, 0, 0, 0xbf8857)
        cylinder(model, 0.225, 0.079, -0.25, 0.057, 0, 0xffeed3)
        ellipsoid(model, 0.30, 0.17, 0.32, -0.25, 0.15, -0.025, 0xd99355)
        cylinder(model, 0.13, 0.25, 0.29, 0.16, 0, 0xefebe2, {}, 0.165)
        cylinder(model, 0.117, 0.022, 0.29, 0.293, 0, 0x835e4d)
        break
      case 'crate':
        box(model, 0.94, 0.32, 0.54, 0, 0.08, 0, 0xb77d56, 0.056)
        for (const x of [-0.28, 0, 0.28]) {
          ellipsoid(model, 0.24, 0.25, 0.24, x, 0.30, 0, x === 0 ? 0x90aa6a : 0xdb8a65)
        }
        break
      case 'clipboard':
        box(model, 0.78, 0.61, 0.13, 0, 0, 0, 0x95694e, 0.035)
        box(model, 0.66, 0.47, 0.055, 0, -0.01, 0.077, 0xf7e9cc, 0.020)
        box(model, 0.28, 0.09, 0.067, 0, 0.22, 0.091, 0x71828a, 0.024)
        break
    }
    model.visible = false
    return { tool, model }
  }

  function actor(resident) {
    const root = group(layers.residents)
    const body = group(root)
    const hips = 0x546678
    const shoes = 0x414a5a
    const outfit = new THREE.Color(resident.color || 0xe5a588).offsetHSL(0, 0.10, -0.016)
    const skin = resident.skin || 0xecc2a0
    const hair = resident.hair || 0x4c3b37
    const hairStyle = siteWork(resident) ? 'helmet' : resident.hairStyle
    const relativeSize = residentSize(resident)
    root.scale.setScalar(townScale.residentRig * relativeSize)
    box(body, 0.81, 0.29, 0.53, 0, 0.67, 0, hips, 0.15)
    ellipsoid(body, 1.03, 1.08, 0.73, 0, 1.15, 0, outfit)
    box(body, 0.49, 0.16, 0.10, 0, 1.55, 0.345, 0xffe9cd, 0.043)
    box(body, 0.13, 0.29, 0.068, 0, 1.40, 0.382, vary(outfit, -0.10), 0.022)
    const head = group(body, 0, 1.99, 0.025)
    const anchor = group(head, 0, 0.73, 0)
    ellipsoid(head, 1.10, 0.99, 0.92, 0, -0.03, 0, skin)
    ellipsoid(head, 1.14, 0.77, 0.95, 0, 0.27, -0.10, hair)
    ellipsoid(head, 1.09, hairStyle === 'bob' ? 0.76 : 0.61, 0.62, 0, 0.005, -0.25, hair)
    for (const side of [-1, 1]) {
      ellipsoid(head, 0.20, 0.26, 0.20, side*0.52, -0.09, 0.01, skin)
      ellipsoid(head, 0.117, 0.147, 0.071, side*0.20, -0.045, 0.43, 0x41343a)
      ellipsoid(head, 0.182, 0.103, 0.033, side*0.33, -0.19, 0.411, 0xd89489)
    }
    ellipsoid(head, 0.115, 0.079, 0.093, 0, -0.14, 0.455, vary(skin, -0.015))
    const mouth = ellipsoid(head, 0.128, 0.055, 0.038, 0, -0.251, 0.438, 0x9e655d)
    const bangs = ellipsoid(head, 0.77, 0.31, 0.47, -0.10, 0.24, 0.21, hair)
    bangs.rotation.z = 0.20
    if (hairStyle === 'bun') {
      ellipsoid(head, 0.52, 0.54, 0.48, 0.05, 0.44, -0.39, hair)
    } else if (hairStyle === 'braid') {
      for (const side of [-1, 1]) {
        ellipsoid(head, 0.26, 0.67, 0.28, side*0.475, -0.21, -0.14, hair)
        ellipsoid(head, 0.22, 0.15, 0.23, side*0.46, -0.48, -0.13, outfit)
      }
    } else if (hairStyle === 'helmet' || hairStyle === 'cap') {
      const capColor = hairStyle === 'helmet' ? 0xf4bd62 : vary(outfit, 0.07)
      ellipsoid(head, 1.19, 0.57, 1.00, 0, 0.35, -0.031, capColor)
      ellipsoid(head, 1.16, 0.105, 0.74, 0, 0.24, 0.28, capColor)
      if (hairStyle === 'helmet') box(head, 0.11, 0.08, 0.68, 0, 0.625, -0.03, 0xe4a651, 0.038)
    } else if (hairStyle === 'glasses') {
      const wire = geometry('resident-glasses', () => new THREE.TorusGeometry(0.133, 0.021, 6, 12))
      for (const side of [-1, 1]) mesh(head, wire, 0x5a5660, side*0.197, -0.046, 0.470)
      box(head, 0.12, 0.027, 0.034, 0, -0.062, 0.47, 0x5a5660, 0.010)
    }
    if (resident.kind === 'student') box(body, 0.65, 0.65, 0.34, 0, 1.22, -0.35, vary(outfit, -0.115), 0.143)

    const arms = []
    const legs = []
    for (const side of [-1, 1]) {
      const hand = group(body, side*0.48, 1.44, 0.012)
      hand.rotation.z = side*0.12
      ellipsoid(hand, 0.35, 0.57, 0.35, 0, -0.21, 0, vary(outfit, -0.038))
      ellipsoid(hand, 0.26, 0.32, 0.27, 0, -0.53, 0.035, skin)
      arms.push(hand)
      const leg = group(body, side*0.233, 0.70, 0)
      box(leg, 0.30, 0.44, 0.36, 0, -0.24, 0, hips, 0.104)
      box(leg, 0.36, 0.23, 0.49, 0, -0.53, 0.085, shoes, 0.088)
      legs.push(leg)
    }
    const siteTool = siteWork(resident) ? resident.role.includes('工程师') ? 'clipboard' : 'hammer' : undefined
    const work = buildResidentTool(body, arms[1], resident.work, siteTool)
    root.traverse(node => {
      if (node.isMesh) {
        node.material = material(node.material.color, 'resident')
        node.castShadow = false
      }
    })
    const pick = new THREE.Mesh(geometry('resident-pick', () => new THREE.SphereGeometry(1.15, 9, 6)), new THREE.MeshBasicMaterial({ visible: false }))
    pick.position.y = 1.38
    pick.scale.set(0.79, 1.12, 0.68)
    pick.userData.residentId = resident.id
    root.add(pick)
    residentPicks.push(pick)
    return { root, body, head, anchor, mouth, arms, legs, work, pick, signature: residentSignature(resident), phase: paint() * TAU }
  }

  const residentSize = resident => resident.age < 6 ? 0.54 + resident.age * 0.041
    : resident.age < 18 ? 0.76 + (resident.age - 6) * 0.016 : resident.age >= 65 ? 0.92 : 1
  const simpleSphere = geometry('crowd-sphere', () => new THREE.SphereGeometry(1, 7, 5))
  const simpleCube = geometry('crowd-box', () => new THREE.BoxGeometry(1, 1, 1))
  const crowdPaint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, emissive: 0x738594, emissiveIntensity: 0.09 })
  const carPaint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 })
  const crowdParts = ['body', 'head', 'hair', 'legA', 'legB', 'armA', 'armB', 'prop']
  const carParts = ['base', 'roof', 'windows', 'wheels']
  const display = new Map()
  const pickIds = []
  const tintCache = new Map()
  let crowdBatch
  let carBatch

  function createBatch(previous, parent, names, capacity, paintMaterial, shapes) {
    if (previous?.capacity >= capacity) return previous
    for (const mesh of Object.values(previous?.parts ?? {})) {
      mesh.removeFromParent()
      mesh.dispose()
    }
    const size = Math.max(128, Math.ceil(capacity / 128) * 128)
    const parts = Object.fromEntries(names.map((name, index) => {
      const mesh = new THREE.InstancedMesh(shapes[index] ?? simpleSphere, paintMaterial, size)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 275)
      mesh.count = 0
      mesh.userData.palette = []
      parent.add(mesh)
      return [name, mesh]
    }))
    return { capacity: size, parts }
  }

  function instancePart(mesh, index, pose, offset, size, color, tilt = 0) {
    const [x, y, z] = offset
    const [sx, sy, sz] = size
    const { cos, sin } = pose
    const pitchCos = tilt ? Math.cos(tilt) : 1
    const pitchSin = tilt ? Math.sin(tilt) : 0
    const matrix = mesh.instanceMatrix.array
    const pointer = 16 * index
    matrix[pointer] = cos * sx
    matrix[pointer + 1] = 0
    matrix[pointer + 2] = -sin * sx
    matrix[pointer + 3] = 0
    matrix[pointer + 4] = sin * pitchSin * sy
    matrix[pointer + 5] = pitchCos * sy
    matrix[pointer + 6] = cos * pitchSin * sy
    matrix[pointer + 7] = 0
    matrix[pointer + 8] = sin * pitchCos * sz
    matrix[pointer + 9] = -pitchSin * sz
    matrix[pointer + 10] = cos * pitchCos * sz
    matrix[pointer + 11] = 0
    matrix[pointer + 12] = pose.x + cos * x + sin * z
    matrix[pointer + 13] = y + 0.1
    matrix[pointer + 14] = pose.z + cos * z - sin * x
    matrix[pointer + 15] = 1
    if (mesh.userData.palette[index] !== color) {
      mesh.userData.palette[index] = color
      if (!tintCache.has(color)) tintCache.set(color, new THREE.Color(color))
      mesh.setColorAt(index, tintCache.get(color))
      mesh.instanceColor.needsUpdate = true
    }
  }

  function poseAt(resident, fraction) {
    let pose = display.get(resident.id)
    if (!pose) {
      pose = { x: resident.x, z: resident.z, heading: resident.heading }
      display.set(resident.id, pose)
    }
    interpolatePose(resident, fraction, pose)
    pose.cos = Math.cos(pose.heading)
    pose.sin = Math.sin(pose.heading)
    pose.height = residentSize(resident) * townScale.residentRig * 2.78
    return pose
  }

  function paintCrowd(people, detail, speakers, step, motion, fraction) {
    crowdBatch = createBatch(crowdBatch, layers.residents, crowdParts, people.length, crowdPaint,
      [simpleSphere, simpleSphere, simpleSphere, simpleSphere, simpleSphere, simpleSphere, simpleSphere, simpleCube])
    const { parts } = crowdBatch
    let index = 0
    let gear = 0
    let gesturing = 0
    pickIds.length = 0
    const current = new Set()
    const showTools = camera.zoom >= 1.55
    const showArms = camera.zoom >= 1.25
    for (const resident of people) {
      const pose = poseAt(resident, fraction)
      current.add(resident.id)
      pose.resting = resident.mode === 'idle' && resident.activityKind === 'sleep'
      pose.onFoot = !pose.resting && resident.mode !== 'car' && resident.mode !== 'bus'
      if (!pose.onFoot || detail.has(resident.id)) continue
      const s = residentSize(resident) * townScale.residentRig
      const phase = pose.phase ?? (index * 2.4)
      const walking = resident.mode === 'walk'
      const working = resident.mode === 'idle' && ['work', 'study', 'repair', 'project', 'planning', 'patrol'].includes(resident.activityKind)
      const talking = speakers.has(resident.id)
      const animateArms = showArms || walking || working || talking
      pose.phase = motion ? phase + step * (walking ? 8.4 : working ? 4.2 : 2.9) : phase
      const swing = Math.sin(pose.phase)
      const stride = walking ? swing * 0.32 * s : 0
      const bounce = walking ? Math.abs(stride) * 0.27 : 0
      const cloth = resident.color
      instancePart(parts.body, index, pose, [0, s * 1.04 + bounce, 0], [s * 0.49, s * 0.52, s * 0.35], cloth)
      instancePart(parts.head, index, pose, [0, s * 1.89 + bounce, 0.025], [s * 0.54, s * 0.49, s * 0.44], resident.skin)
      instancePart(parts.hair, index, pose, [0, s * 2.12 + bounce, -0.11], [s * 0.56, s * 0.4, s * 0.46],
        resident.hairStyle === 'helmet' || siteWork(resident) ? '#e8ad53' : resident.hair)
      for (const side of [-1, 1]) {
        const leg = side < 0 ? parts.legA : parts.legB
        const arm = side < 0 ? parts.armA : parts.armB
        instancePart(leg, index, pose, [side * s * 0.22, s * 0.36 + bounce, stride * side],
          [s * 0.18, s * 0.29, s * 0.20], '#455362', side * stride)
        if (animateArms) {
          const lift = working || talking ? s * (0.16 + 0.11 * swing) : 0
          instancePart(arm, gesturing, pose, [side * s * 0.54, s * 1.04 + bounce + lift, -side * stride + lift],
            [s * 0.13, s * 0.28, s * 0.16], cloth, working ? -0.95 - swing * 0.32 : talking ? -0.5 - swing * 0.25 : -side * stride)
        }
      }
      if (animateArms) gesturing += 1
      if (showTools && working && !talking) {
        const service = places[resident.work]?.service
        const color = service === 'health' ? '#f7ebd8' : service === 'repair' ? '#f1bc55' : service === 'school' ? '#406a87' : '#c59d68'
        instancePart(parts.prop, gear++, pose, [s * 0.27, s * (1.3 + swing * 0.07), s * 0.61],
          [s * 0.64, s * 0.27, s * 0.33], color, swing * 0.25)
      }
      pickIds.push(resident.id)
      index += 1
    }
    for (const id of display.keys()) if (!current.has(id)) display.delete(id)
    for (const [name, mesh] of Object.entries(parts)) {
      mesh.count = name === 'prop' ? gear : name.startsWith('arm') ? gesturing : index
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  function paintCars(vehicles, fraction) {
    const cars = vehicles.filter(vehicle => vehicle.kind === 'car')
    carBatch = createBatch(carBatch, layers.traffic, carParts, cars.length, carPaint, carParts.map(() => simpleCube))
    const { parts } = carBatch
    const pose = {}
    for (const [index, car] of cars.entries()) {
      interpolatePose(car, fraction, pose)
      pose.sin = Math.sin(pose.heading)
      pose.cos = Math.cos(pose.heading)
      instancePart(parts.wheels, index, pose, [0, 0.33, 0], [townScale.carWidth + 0.13, 0.51, 2.85], '#495760')
      instancePart(parts.base, index, pose, [0, 0.73, 0], [townScale.carWidth, 0.59, townScale.carLength], car.color)
      instancePart(parts.windows, index, pose, [0, 1.15, -0.20], [1.57, 0.46, 2.26], '#7c9eaa')
      instancePart(parts.roof, index, pose, [0, 1.43, -0.27], [1.45, 0.19, 1.70], car.color)
    }
    for (const mesh of Object.values(parts)) {
      mesh.count = cars.length
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  function vehicleModel(vehicle) {
    const bus = vehicle.kind === 'bus'
    const truck = vehicle.kind === 'truck'
    const width = bus ? townScale.busWidth : truck ? 1.98 : townScale.carWidth
    const length = bus ? townScale.busLength : truck ? 5.45 : townScale.carLength
    const root = group(layers.traffic)
    const color = vehicle.color || (bus ? 0xe7aa59 : 0xea9776)
    const baseY = bus ? 0.86 : 0.58
    const darkRubber = 0x535e66
    const glass = 0x779caa
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const wheel = cylinder(root, bus ? 0.37 : 0.33, 0.24, x*width/2, 0.38, z*length*0.31, darkRubber)
        wheel.rotation.z = Math.PI/2
        const hub = cylinder(root, bus ? 0.19 : 0.16, 0.258, x*width/2, 0.38, z*length*0.31, 0xb3b7ae)
        hub.rotation.z = Math.PI/2
      }
    }
    box(root, width+0.06, bus ? 1.01 : 0.63, length, 0, baseY, 0, color, 0.20)
    if (bus) {
      box(root, width-0.025, 1.07, length-0.13, 0, 1.76, 0, 0xf1e3b9, 0.26)
      box(root, width-0.2, 0.14, length-0.28, 0, 2.32, 0, vary(color, 0.13), 0.063)
      for (const x of [-1, 1]) {
        for (let i = 0; i < 5; i += 1) {
          box(root, 0.05, 0.65, 0.85, x*(width/2 + 0.001), 1.78, (i-2)*0.963, glass, 0.014, { kind: 'glass' })
        }
        box(root, 0.043, 0.18, length-0.13, x*(width/2+0.045), 1.29, 0, vary(color, 0.08), 0.012)
      }
      box(root, width-0.26, 0.67, 0.085, 0, 1.77, length/2 - 0.046, glass, 0.027, { kind: 'glass' })
      box(root, width-0.55, 0.54, 0.077, 0, 1.75, -length/2 + 0.042, glass, 0.025, { kind: 'glass' })
      box(root, 0.74, 0.16, 0.075, 0, 2.224, length/2 - 0.056, 0x728583, 0.024)
    } else if (truck) {
      box(root, 1.91, 1.12, 1.46, 0, 1.24, 1.62, color, 0.11)
      box(root, 1.63, 0.48, 0.09, 0, 1.53, 2.34, glass, 0.04)
      box(root, 1.88, 0.21, 3.22, 0, 0.94, -0.76, 0xa2724d, 0.05)
      for (const x of [-0.79, 0.79]) box(root, 0.14, 0.37, 3.17, x, 1.16, -0.77, color, 0.03)
      for (const z of [-1.72, -0.81, 0.14]) box(root, 1.46, 0.69, 0.82, 0, 1.29, z, 0xd4b475, 0.08)
    } else {
      box(root, width*0.84, 0.71, length*0.59, 0, 1.03, -length*0.062, glass, 0.24, { kind: 'glass' })
      box(root, width*0.78, 0.18, length*0.45, 0, 1.425, -length*0.071, vary(color, 0.09), 0.055)
      for (const x of [-1, 1]) box(root, 0.081, 0.44, 0.16, x*width*0.406, 1.13, -length*0.105, color, 0.026)
    }
    for (const x of [-1, 1]) {
      box(root, width*(bus ? 0.21 : 0.26), 0.18, 0.089, x*width*0.326, baseY + 0.08, length/2+0.027, 0xfcf0ca, 0.032, { kind: 'lamp' })
      box(root, width*0.16, 0.15, 0.066, x*width*0.348, baseY + 0.02, -length/2-0.02, 0xe27d70, 0.022, { kind: 'lamp' })
    }
    box(root, width * 0.83, 0.15, 0.11, 0, 0.40, length/2+0.05, 0xc7c6b4, 0.035)
    if (bus) root.scale.y = 1.17
    root.traverse(node => { if (node.isMesh) node.castShadow = false })
    return root
  }

  const ring = group(layers.focus)
  const ringGeometry = new THREE.TorusGeometry(1.22, 0.077, 9, 48)
  const ringStroke = mesh(ring, ringGeometry, 0x387f68, 0, 0.055, 0, { kind: 'unlit', shadow: false, receive: false })
  ringStroke.rotation.x = -Math.PI/2
  const ringHalo = mesh(ring, new THREE.TorusGeometry(1.3, 0.064, 8, 48), 0xfff3d3, 0, 0.045, 0, { kind: 'unlit', shadow: false, receive: false })
  ringHalo.rotation.x = -Math.PI/2
  ring.visible = false

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const projected = new THREE.Vector3()
  let pickStart = null
  let latestState = null
  let selected = null
  let following = null
  let cameraGoal = null
  let lastFrame = 0
  let currentSky = -1
  let lightClock = -1
  let lightPower = true
  let lightNetwork = -1
  let lightWeather = null
  let shadowPeriod = -1
  let civicStamp = ''

  function interruptFocus() {
    cameraGoal = null
  }
  controls.addEventListener('start', interruptFocus)

  function resize() {
    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)
    const aspect = width / height
    viewHeight = Math.max(overview.height * 1.2, overview.width * 1.065 / aspect)
    viewWidth = viewHeight * aspect
    controls.maxZoom = Math.max(1, Math.min(viewWidth, viewHeight) / closeUpSpan)
    camera.zoom = Math.min(camera.zoom, controls.maxZoom)
    if (cameraGoal) cameraGoal.zoom = Math.min(cameraGoal.zoom, controls.maxZoom)
    camera.left = -viewWidth / 2
    camera.right = viewWidth / 2
    camera.top = viewHeight / 2
    camera.bottom = -viewHeight / 2
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()

  function hitTest(event) {
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return null
    pointer.set((event.clientX-bounds.left) / bounds.width * 2 - 1, -((event.clientY-bounds.top) / bounds.height)*2+1)
    raycaster.setFromCamera(pointer, camera)
    if (layers.residents.visible) {
      const hits = raycaster.intersectObjects(residentPicks.filter(pick => pick.parent?.visible), false)
      if (hits.length) return { type: 'resident', id: hits[0].object.userData.residentId }
      if (crowdBatch?.parts.head.count) {
        const [crowd] = raycaster.intersectObject(crowdBatch.parts.head, false)
        if (crowd) return { type: 'resident', id: pickIds[crowd.instanceId] }
      }
    }
    if (layers.buildings.visible) {
      const hits = raycaster.intersectObjects(placePicks, false)
      if (hits.length) return { type: 'place', id: hits[0].object.userData.placeId }
    }
    const ground = raycaster.ray.intersectPlane(new THREE.Plane(point(0, 1, 0), -0.06), projected)
    const farm = ground && openGround.find(area => places[area.site].agriculture && includesPoint(area, ground.x, ground.z))
    if (farm) return { type: 'place', id: farm.site }
    return null
  }

  function pointerDown(event) {
    if (event.pointerType === 'touch' && !event.isPrimary) {
      pickStart = null
      return
    }
    if (event.button !== 0 && event.pointerType !== 'touch') return
    pickStart = { x: event.clientX, y: event.clientY, id: event.pointerId }
  }

  function pointerUp(event) {
    if (!pickStart || event.pointerId !== pickStart.id) return
    const distance = Math.hypot(event.clientX-pickStart.x, event.clientY-pickStart.y)
    pickStart = null
    if (distance > 7) return
    const hit = hitTest(event)
    if (hit?.type === 'resident') callbacks.onResidentSelect?.(hit.id)
    if (hit?.type === 'place') callbacks.onPlaceSelect?.(hit.id)
  }

  function pointerMove(event) {
    if (event.buttons) {
      canvas.style.cursor = 'grabbing'
      return
    }
    const hit = hitTest(event)
    canvas.style.cursor = hit ? 'pointer' : 'grab'
    callbacks.onHover?.(hit)
  }

  function pointerCancel() {
    pickStart = null
    canvas.style.cursor = 'grab'
    callbacks.onHover?.(null)
  }

  canvas.style.cursor = 'grab'
  canvas.addEventListener('pointerdown', pointerDown)
  canvas.addEventListener('pointerup', pointerUp)
  canvas.addEventListener('pointermove', pointerMove)
  canvas.addEventListener('pointercancel', pointerCancel)
  canvas.addEventListener('pointerleave', pointerCancel)

  function project(x, z, y = 0) {
    projected.set(x, y, z).project(camera)
    return {
      x: (projected.x + 1) * container.clientWidth / 2,
      y: (1 - projected.y) * container.clientHeight / 2,
      visible: Math.max(Math.abs(projected.x), Math.abs(projected.y), Math.abs(projected.z)) <= 1,
    }
  }

  function projectResident(id) {
    const entry = residentsById.get(id)
    const pose = display.get(id)
    if (!pose) return null
    if (entry?.root.visible) entry.anchor.getWorldPosition(projected)
    else projected.set(pose.x, pose.onFoot ? pose.height : 2.42, pose.z)
    const screen = project(projected.x, projected.z, projected.y)
    screen.visible = screen.visible && layers.residents.visible
    screen.onFoot = pose.onFoot
    screen.resting = pose.resting
    return screen
  }

  function zoomBy(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return
    interruptFocus()
    camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom)
    camera.updateProjectionMatrix()
  }

  function resetView(options = {}) {
    following = null
    if (options === true || options.immediate) {
      controls.target.copy(defaultTarget)
      camera.position.copy(defaultCamera)
      camera.zoom = 1
      camera.updateProjectionMatrix()
      controls.update()
      cameraGoal = null
      return
    }
    cameraGoal = { target: defaultTarget.clone(), position: defaultCamera.clone(), zoom: 1 }
  }

  function focusPoint(x, z, zoom = 1.55, fit = false) {
    const target = point(x, 0.8, z)
    const position = camera.position.clone().sub(controls.target).add(target)
    const framing = fit ? zoom : Math.max(camera.zoom, zoom)
    cameraGoal = { target, position, zoom: THREE.MathUtils.clamp(framing, controls.minZoom, controls.maxZoom) }
  }

  function focusResident(id) {
    if (!id) return
    const resident = latestState?.residents?.find(person => person.id === id)
    if (resident) focusPoint(resident.x, resident.z, viewWidth / 215)
  }

  function focusPlace(id) {
    const place = places[id]
    const farm = openGround.find(area => area.site === id && place?.agriculture)
    if (farm) {
      const fit = projectedExtent(farm.right - farm.left, farm.bottom - farm.top)
      focusPoint((farm.left + farm.right) / 2, (farm.top + farm.bottom) / 2,
        Math.min(viewWidth / (fit.width * 1.28), viewHeight / (fit.height * 1.40)), true)
    } else if (place) focusPoint(place.x, place.z, viewWidth / 280)
  }

  function focusDistrict(id) {
    const district = districts[id]
    if (district) {
      selectDistrict(id)
      const extent = boundsOf(districtAreas.filter(area => area.id === id).flatMap(area => area.outline))
      const tracts = openGround.filter(area => places[area.site].district === id && places[area.site].agriculture)
      const frame = tracts.length ? boundsOf(tracts.flatMap(area => area.outline)) : extent
      const fit = projectedExtent(frame.right - frame.left, frame.bottom - frame.top)
      const zoom = Math.max(1.18, Math.min(viewWidth / (fit.width * 1.18), viewHeight / (fit.height * 1.24)))
      focusPoint(district.x, district.z, zoom, true)
    }
  }

  function setFollow(id) {
    if (following?.id === id) return
    following = id ? { id, seeded: false, x: 0, z: 0 } : null
    if (following) focusResident(id)
  }

  function selectResident(id) {
    selected = id
  }

  function setLayer(name, enabled) {
    const normalized = { people: 'residents', citizens: 'residents', vehicles: 'traffic', scenery: 'plants' }[name] || name
    if (layers[normalized]) layers[normalized].visible = Boolean(enabled)
  }

  const nightSun = new THREE.Color(0x93a9e5)
  const daySun = new THREE.Color(0xfff0d9)
  const eveningSun = new THREE.Color(0xffba92)
  const skyDark = new THREE.Color(0x8c9ac4)
  const skyLight = new THREE.Color(0xeaf5ff)

  function lighting(minute, weather, state) {
    const powered = (state?.urban?.economy?.stock.power ?? 1) > 0.2
    const networkKey = state?.urban?.network.revision ?? 0
    if (lightClock === minute && lightWeather === weather && lightPower === powered && lightNetwork === networkKey) return
    lightClock = minute
    lightWeather = weather
    lightPower = powered
    lightNetwork = networkKey
    const hour = (((minute % 1440) + 1440) % 1440)/60
    const altitude = Math.sin((hour-6)/24*TAU)
    const daylight = THREE.MathUtils.smoothstep(altitude, -0.16, 0.61)
    const lowSun = THREE.MathUtils.smoothstep(altitude, -0.11, 0.19) * (1-THREE.MathUtils.smoothstep(altitude, 0.22, 0.76))
    sun.color.copy(nightSun).lerp(daySun, daylight).lerp(eveningSun, lowSun*0.78)
    hemisphere.color.copy(skyDark).lerp(skyLight, daylight)
    const overcast = weather?.severity ?? 0
    sun.intensity = (0.65 + 1.90*daylight) * (1 - overcast * 0.63)
    hemisphere.intensity = 0.78 + daylight*1.23
    fill.intensity = 0.36 + daylight*0.06
    sun.position.set(-1110 + (hour-9)*78, 705 + 1065*Math.max(altitude, 0.28), 855)
    const bucket = Math.floor(minute / 24)
    if (bucket !== shadowPeriod) {
      shadowPeriod = bucket
      renderer.shadowMap.needsUpdate = true
    }
    streetlightPools.source.opacity = powered ? (1-daylight) * 0.71 : 0
    streetlightPools.pools.visible = streetlightPools.source.opacity > 0.06
    if (streetlightPools.pools.visible && state?.urban?.network) {
      for (const { pool, at } of streetlightPools.bulbs) pool.visible = availableUtility(state, 'power', at) > 0.02
    }
    for (const { paintMaterial, light } of lamplight) {
      paintMaterial.emissiveIntensity = powered ? (1-daylight) * (light ? 0.95 : 0.29) : 0
    }
    for (const paintMaterial of residentMaterials) {
      paintMaterial.emissiveIntensity = 0.045 + (1-daylight) * 0.17
    }
    crowdPaint.emissiveIntensity = 0.09 + (1 - daylight) * 0.28
    const sky = Math.round((1 - daylight) * 11)
    if (sky !== currentSky) {
      currentSky = sky
      canvas.style.backgroundColor = `rgba(79, 90, 147, ${sky/17})`
    }
  }

  function animateResident(entry, resident, pose, step, time, speed, motion, speaking) {
    const { root, body, head, mouth, legs, arms, work } = entry
    entry.mode = resident.mode
    root.visible = pose.onFoot
    const walking = resident.mode === 'walk'
    const chatting = root.visible && resident.chatUntil > time
    const working = Boolean(work) && !chatting && resident.mode === 'idle' &&
      ['work', 'study', 'repair', 'project', 'planning', 'patrol'].includes(resident.activityKind)
    root.position.set(pose.x, 0.15, pose.z)
    root.rotation.y = pose.heading

    if (motion) {
      const rate = walking ? 8.8 + Math.min(5, speed - 1) : chatting ? 5.3 : working ? 4.2 : 1.8
      entry.phase += step * rate
    }
    const beat = Math.sin(entry.phase)
    const pulse = Math.sin(entry.phase*0.61)
    for (let i = 0; i < 2; i += 1) {
      const side = i ? 1 : -1
      legs[i].rotation.x = walking ? beat*side*0.78 : 0
      arms[i].rotation.x = walking ? -beat*side*0.66 : 0
      arms[i].rotation.z = side*0.14
    }
    body.position.y = walking ? Math.abs(beat)*0.175 : pulse*0.024
    body.rotation.x = walking ? 0.07 : 0
    body.rotation.z = walking ? beat*0.074 : pulse*0.017
    head.rotation.x = walking ? -0.07 + beat*0.06 : 0
    head.rotation.z = 0
    mouth.scale.y = chatting && speaking ? 0.040 + Math.abs(Math.sin(entry.phase*3.0))*0.041 : 0.0275

    if (work) work.model.visible = working
    if (chatting) {
      arms[1].rotation.x = speaking ? -0.86 + beat*0.51 : -0.22 - Math.max(0, pulse)*0.25
      arms[1].rotation.z = speaking ? 0.37 + beat*0.13 : 0.20
      arms[0].rotation.x = speaking ? -0.47 + pulse*0.25 : -0.13
      arms[0].rotation.z = speaking ? -0.31 - beat*0.11 : -0.14
      head.rotation.x = speaking ? pulse*0.11 : 0.09 + beat*0.10
      head.rotation.z = speaking ? pulse*0.07 : -0.08 + pulse*0.034
      body.rotation.z += speaking ? beat*0.052 : pulse*0.018
    } else if (working) {
      const { model, tool } = work
      if (tool === 'hammer') {
        const stroke = Math.pow((1 + beat)/2, 1.8)
        arms[1].rotation.x = -0.52 - stroke*1.62
        arms[1].rotation.z = 0.31
        arms[0].rotation.x = -0.75 + pulse*0.19
        body.rotation.x = 0.04 + stroke*0.11
        head.rotation.x = 0.08 - stroke*0.09
      } else {
        arms[1].rotation.x = -1.09 + beat*(tool === 'clipboard' ? 0.30 : 0.11)
        arms[0].rotation.x = -1.04 - pulse*0.11
        head.rotation.x = 0.20 + pulse*0.14
        model.position.y = 1.12 + pulse*0.06
        model.rotation.x = tool === 'book' ? pulse*0.13 : beat*0.045
        model.rotation.z = pulse*0.045
      }
    }
  }

  function updateCivicScene(state) {
    const urban = state?.urban
    if (!urban) return
    const stamp = `${Math.floor(state.time / 6)}:${urban.revision}:${urban.nextId}:${urban.incidents.length}:${urban.network.revision}`
    if (stamp === civicStamp) return
    civicStamp = stamp
    for (const [id, plot] of reservedPlots) plot.visible = !urban.assets[id].active
    for (const [id, { color, mesh }] of networkObjects) {
      const line = urban.network.lines[id]
      mesh.visible = Boolean(line)
      const tone = wireColors[line?.fault ? 'fault' : color]
      if (mesh.material !== tone) mesh.material = tone
    }
    const work = new Map(urban.projects.filter(item => item.status === 'building').map(item => [item.place, item]))
    for (const [id, { node, parcel, staging }] of plannedModels) {
      const visible = urban.assets[id].active
      if (node.visible !== visible) renderer.shadowMap.needsUpdate = true
      node.visible = visible
      parcel.visible = !node.visible && (!places[id].surveyCandidate || work.has(id) || urban.planning.proposals.some(plan => plan.place === id && plan.survey))
      staging.visible = work.get(id)?.work.startedAt != null
      if (staging.visible) staging.scale.y = 0.35 + work.get(id).progress * 0.65
    }
    for (const [id, upgrade] of upgradeModels) upgrade.visible = urban.assets[id].level > 1
    const active = new Set()
    for (const incident of urban.incidents) {
      active.add(incident.id)
      if (incidentModels.has(incident.id)) continue
      const segment = roadSegments.find(item => item.id === incident.segmentId)
      const angle = segment?.axis === 'x' ? Math.PI / 2 : 0
      const node = group(layers.alerts, incident.x, 0.15, incident.z, angle)
      const fieldFault = incident.networkEdge
      box(node, fieldFault ? 2.3 : 5, 0.12, fieldFault ? 4.2 : 1.15, 0, 0.005, 0,
        incident.type === 'power' ? 0xd0ab53 : fieldFault ? 0x80bdc8 : 0xd1b69b, 0.095, { shadow: false })
      for (const x of [-1.8, -0.6, 0.6, 1.8]) {
        cylinder(node, 0.24, 0.71, x, 0.4, 0.26, 0xe98849, {}, 0.06)
        cylinder(node, 0.19, 0.14, x, 0.39, 0.26, 0xffedcf, {}, 0.16)
      }
      box(node, 4.7, 0.27, 0.18, 0, 0.97, -0.19, fieldFault ? 0xefb85a : 0xe76a58, 0.043, { shadow: false })
      if (!fieldFault && !incident.affected.length) {
        box(node, townScale.carWidth, 0.58, townScale.carLength, 0.88, 0.57, 2.55, 0xad735d, 0.18, { shadow: false })
        box(node, 1.58, 0.58, 2.08, 0.88, 1.09, 2.49, 0x70899d, 0.15, { shadow: false })
      }
      incidentModels.set(incident.id, node)
    }
    for (const [id, node] of incidentModels) {
      if (active.has(id)) continue
      node.removeFromParent()
      incidentModels.delete(id)
    }
  }

  function removeDetailed(id, entry) {
    entry.root.removeFromParent()
    residentPicks.splice(residentPicks.indexOf(entry.pick), 1)
    entry.pick.material.dispose()
    residentsById.delete(id)
  }

  function render(state, delta = 0.016, elapsed, fraction = 1) {
    latestState = state
    const time = state?.time ?? 505
    const motion = !state?.paused
    const step = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.1) : 0.016
    const frameTime = Number.isFinite(elapsed) ? elapsed : lastFrame + step
    const cameraElapsed = Math.max(step, frameTime - lastFrame)
    lastFrame = frameTime
    if (state?.selectedId !== undefined) selected = state.selectedId
    lighting(time, state?.urban?.weather, state)
    updateCivicScene(state)
    const ship = state?.urban?.harbor?.order
    if (harborVessel) {
      const progress = ship ? THREE.MathUtils.clamp((time + fraction - ship.opened) / (ship.eta - ship.opened), 0, 1) : 0
      harborVessel.visible = Boolean(ship && progress > 0.55)
      const berth = ship?.phase === '外河口候泊' ? 215 : quay.z
      const z = THREE.MathUtils.lerp(quay.approach, berth, Math.max(0, (progress - 0.55) / 0.45))
      harborVessel.position.set(shoreEast(z) - 10.4, Math.sin(lastFrame * 1.03) * 0.10, z)
    }
    parkExtension.visible = Boolean(state?.services?.construction?.completed)

    const speakers = new Set()
    const detail = new Set([selected, following?.id].filter(Boolean))
    const people = state?.residents ?? []
    const peopleById = new Map(people.map(person => [person.id, person]))
    for (const conversation of state?.conversations ?? []) {
      const line = conversation.lines.find(turn => turn.startTime <= time && time < turn.endTime)
      if (line) speakers.add(line.residentId)
      if (detail.size < 7 && conversation.residentIds.some(id => {
        const person = peopleById.get(id)
        return person && Math.hypot(person.x - controls.target.x, person.z - controls.target.z) < 56
      })) conversation.residentIds.forEach(id => detail.add(id))
    }

    if (camera.zoom >= 1.8) {
      for (const person of people) {
        if (detail.size >= 12) break
        if (siteWork(person) && Math.hypot(person.x - controls.target.x, person.z - controls.target.z) < 39) detail.add(person.id)
      }
      const near = people.filter(person => person.mode === 'walk' || person.mode === 'idle')
        .map(person => [person.id, Math.hypot(person.x - controls.target.x, person.z - controls.target.z)])
        .filter(([, distance]) => distance < 30)
        .sort((a, b) => a[1] - b[1]).slice(0, 11)
      for (const [id] of near) detail.add(id)
    }
    paintCrowd(people, detail, speakers, step, motion, fraction)
    for (const [id, entry] of residentsById) {
      if (!detail.has(id)) {
        entry.root.visible = false
        if (!peopleById.has(id) || lastFrame - entry.seen > 14) removeDetailed(id, entry)
      }
    }
    for (const id of detail) {
      const resident = peopleById.get(id)
      if (!resident) continue
      let entry = residentsById.get(resident.id)
      if (entry && entry.signature !== residentSignature(resident)) {
        removeDetailed(id, entry)
        entry = null
      }
      if (!entry) {
        entry = actor(resident)
        residentsById.set(resident.id, entry)
      }
      entry.seen = lastFrame
      entry.root.scale.setScalar(townScale.residentRig * residentSize(resident))
      animateResident(entry, resident, display.get(id), step, time, state.speed ?? 1, motion, speakers.has(resident.id))
    }

    const selectedPerson = state?.residents?.find(resident => resident.id === selected)
    const selectedPose = display.get(selected)
    showRoute(selectedPerson, selectedPose)
    const selectedRoot = residentsById.get(selected)?.root
    ring.visible = Boolean(selectedRoot?.visible && selectedPerson) && layers.residents.visible
    if (ring.visible) {
      ring.position.set(selectedRoot.position.x, 0.14, selectedRoot.position.z)
      ring.scale.setScalar(0.68 + Math.sin(lastFrame*3.2)*0.033)
    }

    const activeVehicles = new Set()
    paintCars(state?.vehicles ?? [], fraction)
    const busPose = {}
    for (const vehicle of state?.vehicles ?? []) {
      if (vehicle.kind !== 'bus' && vehicle.kind !== 'truck') continue
      activeVehicles.add(vehicle.id)
      let node = vehiclesById.get(vehicle.id)
      if (!node) {
        node = vehicleModel(vehicle)
        node.rotation.y = vehicle.heading ?? vehicle.angle ?? 0
        vehiclesById.set(vehicle.id, node)
      }
      node.visible = true
      interpolatePose(vehicle, fraction, busPose)
      node.position.set(busPose.x, 0.12, busPose.z)
      node.rotation.y = busPose.heading
    }
    for (const [id, vehicle] of vehiclesById) {
      if (!activeVehicles.has(id)) vehicle.visible = false
    }

    if (following) {
      const resident = display.get(following.id)
      if (resident) {
        if (following.seeded) {
          const dx = resident.x - following.x
          const dz = resident.z - following.z
          controls.target.x += dx
          controls.target.z += dz
          camera.position.x += dx
          camera.position.z += dz
          if (cameraGoal) {
            cameraGoal.target.x += dx
            cameraGoal.target.z += dz
            cameraGoal.position.x += dx
            cameraGoal.position.z += dz
          }
        }
        following.x = resident.x
        following.z = resident.z
        following.seeded = true
      }
    }
    if (cameraGoal) {
      const amount = 1 - Math.exp(-cameraElapsed * 8)
      camera.position.lerp(cameraGoal.position, amount)
      controls.target.lerp(cameraGoal.target, amount)
      camera.zoom *= Math.pow(cameraGoal.zoom / camera.zoom, amount)
      if (camera.position.distanceToSquared(cameraGoal.position) < 0.001 && Math.abs(camera.zoom - cameraGoal.zoom) < 0.002) {
        camera.position.copy(cameraGoal.position)
        controls.target.copy(cameraGoal.target)
        camera.zoom = cameraGoal.zoom
        cameraGoal = null
      }
      camera.updateProjectionMatrix()
    }
    controls.update()
    for (const { node, x, z, width, phase } of movingWater) {
      node.position.x = x + Math.sin(lastFrame*0.58 + phase)*0.43
      node.position.z = z + Math.cos(lastFrame*0.71 + phase)*0.34
      node.scale.x = width * (1 + Math.sin(lastFrame*1.21 + phase) * 0.18)
    }
    for (const animate of animatedProps) animate(lastFrame, time)
    renderer.render(scene, camera)
  }

  function dispose() {
    observer.disconnect()
    controls.removeEventListener('start', interruptFocus)
    controls.dispose()
    canvas.removeEventListener('pointerdown', pointerDown)
    canvas.removeEventListener('pointerup', pointerUp)
    canvas.removeEventListener('pointermove', pointerMove)
    canvas.removeEventListener('pointercancel', pointerCancel)
    canvas.removeEventListener('pointerleave', pointerCancel)
    const shapes = new Set(geometries.values())
    const paints = new Set(materials.values())
    for (const { border, highlight } of districtLines) {
      paints.add(border)
      paints.add(highlight)
    }
    scene.traverse(node => {
      if (!node.isMesh && !node.isLine) return
      shapes.add(node.geometry)
      paints.add(node.material)
    })
    for (const shape of shapes) shape.dispose()
    for (const paintMaterial of paints) paintMaterial.dispose()
    streetlightPools.texture.dispose()
    renderer.dispose()
    canvas.remove()
  }

  return {
    render, zoomBy, resetView, focusResident, focusPlace, focusDistrict, focusPoint, selectDistrict, setFollow, project, projectResident, setLayer, selectResident, dispose,
    getZoom: () => camera.zoom,
  }
}
