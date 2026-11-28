import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { createCityKaiju, kaijuPatrol } from './city-kaiju'
import { createRoute, roadHalf, startLine } from './route'
import type { Route, Track } from './route'

const standard = (color: T.ColorRepresentation, roughness = 0.85) => new T.MeshStandardMaterial({ color, roughness })
const glow = (color: T.ColorRepresentation) => new T.MeshBasicMaterial({ color })
const cube = new T.BoxGeometry()
const cone = new T.ConeGeometry(1, 1, 7)

function box(parent: T.Object3D, material: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new T.Mesh(cube, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  parent.add(mesh)
  return mesh
}

function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

function ribbon(parent: T.Object3D, route: Route, material: T.Material, left: number, right: number, y: number, start = 0, end = route.length) {
  const positions = []
  const uv = []
  const indices = []
  const segments = Math.max(1, Math.ceil((end - start) / route.step))
  for (let i = 0; i <= segments; i++) {
    const distance = T.MathUtils.lerp(start, end, i / segments)
    const frame = route.frame(distance)
    for (const [offset, u] of [[left, 0], [right, 1]]) {
      const p = frame.point.clone().addScaledVector(frame.right, offset)
      positions.push(p.x, y, p.z)
      uv.push(u, distance / 11)
    }
    if (i < segments) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, material)
  parent.add(mesh)
}

function asphalt(city: boolean) {
  const rng = seededRandom(191)
  const texture = canvasTexture(256, 256, ctx => {
    ctx.fillStyle = city ? '#343349' : '#414651'
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 19000; i++) {
      ctx.fillStyle = rng() > 0.54 ? 'rgba(174,182,205,.15)' : 'rgba(0,0,0,.23)'
      ctx.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2, 1)
    }
    for (const x of [64, 82, 174, 192]) {
      const shade = ctx.createLinearGradient(x - 12, 0, x + 12, 0)
      shade.addColorStop(0, 'transparent')
      shade.addColorStop(0.5, '#090a1426')
      shade.addColorStop(1, 'transparent')
      ctx.fillStyle = shade
      ctx.fillRect(x - 12, 0, 24, 256)
    }
  })
  texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 8
  return new T.MeshStandardMaterial({ map: texture, roughness: 0.88 })
}

function sky(scene: T.Scene, city: boolean) {
  scene.fog = new T.FogExp2(city ? 0x534776 : 0x9c8fa8, city ? 0.0049 : 0.0026)
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new T.Color(city ? '#10234f' : '#466b9a') },
      horizon: { value: new T.Color(city ? '#9574aa' : '#e8ad91') },
      halo: { value: new T.Color(city ? '#f56b96' : '#ffbf86') },
      sun: { value: new T.Vector3(city ? -0.21 : 0.31, 0.092, -1).normalize() },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 top, horizon, halo, sun;
      void main() {
        vec3 d = normalize(direction);
        float elevation = max(0., d.y);
        vec3 color = mix(horizon, top, smoothstep(0., .65, pow(elevation, .65)));
        float distanceToSun = distance(d, sun);
        color = mix(color, halo, .54 * exp(-distanceToSun * 3.));
        color = mix(color, mix(halo, vec3(1.), .73), 1. - smoothstep(.032, .035, distanceToSun));
        float cloud = sin(d.x * 16. + sin(d.z * 19.)) * sin(d.y * 135. + d.x * 9.) * sin(d.y * 88.);
        color += halo * smoothstep(.28, .81, cloud) * (1. - smoothstep(.04, .4, elevation)) * .12;
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const dome = new T.Mesh(new T.SphereGeometry(780, 32, 18), material)
  dome.renderOrder = -1
  scene.add(dome)
}

const facadeStyles = {
  brick: {
    wall: '#503448', frame: '#2e2237', dark: '#211a33', lights: ['#ffa792', '#ffdda9'],
    columns: 5, rows: 7, windowWidth: 0.46, windowHeight: 0.65,
  },
  deco: {
    wall: '#554651', frame: '#302a43', dark: '#2c253e', lights: ['#ffe2a5', '#ffeccf'],
    columns: 7, rows: 9, windowWidth: 0.34, windowHeight: 0.78,
  },
  glass: {
    wall: '#204763', frame: '#17283f', dark: '#254461', lights: ['#67d6f1', '#afeaff'],
    columns: 6, rows: 13, windowWidth: 0.88, windowHeight: 0.73,
  },
  concourse: {
    wall: '#244b70', frame: '#1a324e', dark: '#3b6586', lights: ['#81dcff', '#ffd9b8'],
    columns: 18, rows: 1, windowWidth: 0.91, windowHeight: 0.84,
  },
  office: {
    wall: '#433d62', frame: '#272940', dark: '#232b4b', lights: ['#9aaeff', '#ffbee2'],
    columns: 4, rows: 11, windowWidth: 0.81, windowHeight: 0.39,
  },
  terrace: {
    wall: '#444558', frame: '#252a41', dark: '#242842', lights: ['#82dfd4', '#ffcbad'],
    columns: 5, rows: 5, windowWidth: 0.73, windowHeight: 0.61,
  },
} as const

function cityFacade(kind: keyof typeof facadeStyles, seed: number, columns: number = facadeStyles[kind].columns) {
  const style = facadeStyles[kind]
  const rng = seededRandom(seed)
  const map = canvasTexture(256, 256, ctx => {
    ctx.fillStyle = style.wall
    ctx.fillRect(0, 0, 256, 256)
    const bay = 256 / columns
    const floor = 256 / style.rows
    for (let row = 0; row < style.rows; row++) {
      const y = row * floor
      ctx.fillStyle = style.frame
      ctx.fillRect(0, y, 256, kind === 'brick' ? 4 : 2)
      for (let column = 0; column < columns; column++) {
        const w = bay * style.windowWidth
        const h = floor * style.windowHeight
        const x = (column + 0.5) * bay - w / 2
        const top = y + (floor - h) / 2
        const lit = rng() > 0.66
        ctx.fillStyle = style.dark
        ctx.fillRect(x - 2, top - 2, w + 4, h + 4)
        if (lit) {
          ctx.fillStyle = style.lights[rng() > 0.45 ? 0 : 1]
          ctx.globalAlpha = 0.36 + rng() * 0.54
          ctx.fillRect(x, top, w, h)
          ctx.globalAlpha = 1
        }
        if (kind === 'brick' || kind === 'deco') {
          ctx.fillStyle = style.wall
          ctx.fillRect(x + w / 2 - 1, top, 2, h)
        }
      }
    }
    if (kind === 'glass') {
      const reflection = ctx.createLinearGradient(0, 0, 256, 220)
      reflection.addColorStop(0, '#008cfa00')
      reflection.addColorStop(0.52, '#81c5ff38')
      reflection.addColorStop(0.66, '#3777ab00')
      reflection.addColorStop(1, '#f98fc824')
      ctx.fillStyle = reflection
      ctx.fillRect(0, 0, 256, 256)
    }
  })
  map.anisotropy = 8
  return new T.MeshBasicMaterial({ map })
}

function cityscape(scene: T.Scene, route: Route, rng: () => number) {
  const brick = cityFacade('brick', 74)
  const deco = cityFacade('deco', 78)
  const glass = cityFacade('glass', 81)
  const curvedGlass = cityFacade('glass', 83, 24)
  const concourse = cityFacade('concourse', 93)
  const office = cityFacade('office', 85)
  const terrace = cityFacade('terrace', 89)
  const roof = standard(0x29263e)
  const stone = standard(0x665366)
  const foliage = standard(0x24524e)
  const paving = standard(0x38334c)
  const lobby = cityFacade('concourse', 94, 6)
  const cyan = glow(0x56e0ff)
  const pink = glow(0xff598f)
  const violet = glow(0xa387ff)
  const gold = glow(0xffcb85)
  const drum = new T.CylinderGeometry(0.44, 0.5, 1, 12)
  const crown = new T.CylinderGeometry(0.06, 0.5, 1, 12)
  const ring = new T.CylinderGeometry(0.5, 0.5, 1, 12)
  const hedge = new T.IcosahedronGeometry(1, 0)

  function roundBlock(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, y: number, w: number, h: number, d: number) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.y = y
    mesh.scale.set(w, h, d)
    parent.add(mesh)
  }

  function building(x: number, z: number, width: number, depth: number, height: number, yaw: number) {
    const block = new T.Group()
    block.position.set(x, -0.08, z)
    block.rotation.y = yaw
    scene.add(block)
    const tier = (material: T.Material, base: number, h: number, w: number, d: number, dx = 0) =>
      box(block, material, dx, base + h / 2, 0, w, h, d)
    function rim(material: T.Material, y: number, w: number, d: number, dx = 0) {
      for (const side of [-1, 1]) {
        box(block, material, dx, y, side * d / 2, w, 0.18, 0.25)
        box(block, material, dx + side * w / 2, y, 0, 0.25, 0.18, d)
      }
    }
    tier(paving, 0, 0.21, width + 1.15, depth + 1.15)
    return { block, tier, rim, width, depth, height }
  }

  type Building = ReturnType<typeof building>

  function decoTower({ tier, rim, width: w, depth: d, height: h }: Building) {
    for (const [bottom, top, size] of [[0, 0.65, 1], [0.65, 0.84, 0.75], [0.84, 0.96, 0.48]]) {
      tier(deco, h * bottom, h * (top - bottom), w * size, d * size)
      tier(stone, h * top - 0.36, 0.36, w * size + 0.4, d * size + 0.4)
      rim(gold, h * top - 0.18, w * size + 0.42, d * size + 0.42)
    }
    tier(stone, h * 0.96, h * 0.04, w * 0.22, d * 0.22)
    tier(gold, h, h * 0.13, 0.28, 0.28)
  }

  function glassTower({ block, tier, width: w, depth: d, height: h }: Building, landmark = false) {
    tier(lobby, 0.21, h * 0.11 - 0.21, w * 1.03, d * 1.03)
    tier(roof, h * 0.11 - 0.48, 0.48, w * 1.07, d * 1.07)
    roundBlock(block, drum, curvedGlass, h * 0.53, w, h * 0.86, d)
    roundBlock(block, crown, glass, h * 1.035, w * 0.89, h * 0.15, d * 0.89)
    roundBlock(block, ring, cyan, h * 0.96, w * 0.89, 0.37, d * 0.89)
    if (landmark) {
      for (const [level, size] of [[0.73, 1.18], [0.78, 1.22]]) {
        roundBlock(block, ring, roof, h * level, w * size, 2.3, d * size)
        roundBlock(block, ring, cyan, h * level + 1.15, w * size, 0.3, d * size)
      }
      tier(cyan, h * 1.1, 8, 0.2, 0.2)
    }
  }

  function terracedBlock({ block, tier, rim, width: w, depth: d, height: h }: Building) {
    for (let i = 0; i < 3; i++) {
      const size = 1 - i * 0.24
      const dx = -i * w * 0.075
      const top = h * (i + 1) / 3
      tier(terrace, h * i / 3, h / 3, w * size, d * size, dx)
      tier(stone, top - 0.35, 0.55, w * size + 0.45, d * size + 0.45, dx)
      rim(cyan, top - 0.38, w * size + 0.48, d * size + 0.48, dx)
      for (const side of [-1, 1]) {
        const tree = new T.Mesh(hedge, foliage)
        tree.position.set(dx + w * size * 0.36, top + 0.7, side * d * size * 0.36)
        tree.scale.set(0.85, 1.1, 0.85)
        block.add(tree)
      }
    }
  }

  function brickBlock({ tier, rim, width: w, depth: d, height: h }: Building) {
    tier(brick, 0, h, w, d)
    tier(lobby, 0.21, 2.9, w + 0.3, d + 0.3)
    tier(stone, 3.1, 0.28, w + 0.66, d + 0.66)
    tier(stone, h - 0.45, 0.65, w + 0.7, d + 0.7)
    tier(roof, h, 2.4, w * 0.36, d * 0.58, w * 0.15)
    rim(gold, 3.3, w + 0.15, d + 0.15)
    for (const side of [-1, 1]) {
      tier(roof, h + 0.1, 1.3, 1.1, 1.2, side * w * 0.36)
    }
  }

  function splitTower({ tier, rim, width: w, depth: d, height: h }: Building) {
    tier(office, 0.21, h * 0.24 - 0.21, w, d)
    tier(roof, h * 0.24 - 0.48, 0.48, w + 0.45, d + 0.45)
    tier(lobby, 0.22, 3, w + 0.1, d + 0.1)
    tier(office, h * 0.24, h * 0.76, w * 0.5, d * 0.92, -w * 0.25)
    tier(office, h * 0.24, h * 0.51, w * 0.44, d * 0.75, w * 0.28)
    tier(roof, h, 1.3, w * 0.51, d * 0.93, -w * 0.25)
    rim(violet, h - 0.6, w * 0.51, d * 0.93, -w * 0.25)
    rim(pink, h * 0.75, w * 0.45, d * 0.76, w * 0.28)
  }

  const plots: Array<{ x: number; z: number; radius: number }> = []
  function reserve(x: number, z: number, radius: number) {
    plots.push({ x, z, radius })
  }

  // The opening straight passes under a glass concourse between two towers.
  const { point: bridgePoint, right: bridgeRight, yaw: bridgeYaw } = route.frame(91)
  const bridge = new T.Group()
  bridge.position.copy(bridgePoint)
  bridge.rotation.y = bridgeYaw
  scene.add(bridge)
  for (const side of [-1, 1]) {
    const p = bridgePoint.clone().addScaledVector(bridgeRight, side * 23)
    reserve(p.x, p.z, 13)
    const tower = building(p.x, p.z, 14, 18, side < 0 ? 45 : 54, bridgeYaw)
    splitTower(tower)
    box(bridge, roof, side * 22, 7, 0, 7, 14, 6.2)
    box(bridge, side < 0 ? pink : violet, side * 18.46, 7.5, 2.4, 0.15, 11, 0.14)
  }
  box(bridge, concourse, 0, 12.8, 0, 46, 3.4, 5.8)
  for (const side of [-1, 1]) {
    box(bridge, roof, 0, 12.8 + side * 1.76, 0, 46, 0.32, 6.1)
    for (const z of [-3.08, 3.08]) box(bridge, cyan, 0, 12.8 + side * 1.62, z, 46, 0.16, 0.18)
  }
  for (let x = -19; x <= 19; x += 3.8) {
    box(bridge, cyan, x, 10.85, 0, 0.14, 0.08, 5.8)
  }

  reserve(-31, -119, 16)
  decoTower(building(-31, -119, 20, 17, 69, 0.12))
  reserve(129, -186, 20)
  glassTower(building(129, -186, 25, 26, 96, 0.18), true)

  // Illuminated ribs make the east-side straight feel like a station canopy.
  const rib = new T.TorusGeometry(1, 0.018, 6, 32, Math.PI)
  for (let i = 0; i < 7; i++) {
    const { point, yaw } = route.frame(425 + i * 6)
    const arch = new T.Group()
    arch.position.copy(point)
    arch.rotation.y = yaw
    scene.add(arch)
    for (const side of [-1, 1]) {
      box(arch, roof, side * 13.2, 2.15, 0, 0.75, 4.3, 0.85)
      box(arch, i % 2 === 0 ? cyan : violet, side * 12.79, 2.15, 0, 0.09, 4.3, 0.28)
    }
    const span = new T.Mesh(rib, i % 2 === 0 ? cyan : violet)
    span.position.y = 4.2
    span.scale.set(13.2, 6.2, 1.3)
    arch.add(span)
  }

  for (let x = -180; x <= 275; x += 24) {
    for (let z = -252; z <= 252; z += 25) {
      const px = x + (rng() - 0.5) * 11
      const pz = z + (rng() - 0.5) * 11
      const w = 9 + rng() * 10
      const d = 9 + rng() * 10
      const radius = Math.hypot(w, d) / 2 + 0.9
      const distance = Math.sqrt(route.points.reduce((nearest, p) =>
        Math.min(nearest, (p.x - px) ** 2 + (p.z - pz) ** 2), Infinity))
      const patrol = Math.hypot(
        (px - kaijuPatrol.x) / (kaijuPatrol.width + 13 + radius),
        (pz - kaijuPatrol.z) / (kaijuPatrol.depth + 13 + radius),
      )
      if (distance < 14 + radius || rng() < 0.19 || patrol < 1 ||
          plots.some(plot => Math.hypot(plot.x - px, plot.z - pz) < plot.radius + radius)) continue
      reserve(px, pz, radius)
      const yaw = (rng() - 0.5) * 0.44
      const roll = rng()
      if (pz > 75 && roll < 0.73) {
        brickBlock(building(px, pz, w, d, 9 + rng() * 13, yaw))
      } else if (px > 90 && pz > -100 && roll < 0.66) {
        terracedBlock(building(px, pz, w, d, 13 + rng() * 17, yaw))
      } else if (roll < 0.28) {
        decoTower(building(px, pz, w, d, 26 + rng() * 38, yaw))
      } else if (roll < 0.58) {
        glassTower(building(px, pz, w, d, 24 + rng() * 50, yaw))
      } else {
        splitTower(building(px, pz, w, d, 22 + rng() * 35, yaw))
      }
    }
  }

  for (const side of [-1, 1]) {
    const inner = side * 10.1
    const outer = side * 12.25
    ribbon(scene, route, paving, Math.min(inner, outer), Math.max(inner, outer), 0.075)
    const strip = side * 12.11
    ribbon(scene, route, stone, strip - 0.08, strip + 0.08, 0.085)
  }

  const lamp = standard(0x38364f)
  for (let d = 9; d < route.length; d += 22) {
    for (const side of [-1, 1]) {
      const { point, yaw } = route.frame(d + (side === 1 ? 5 : 0), side * 10.6)
      const post = new T.Group()
      post.position.copy(point)
      post.rotation.y = yaw
      box(post, lamp, 0, 3.1, 0, 0.16, 6.2, 0.16)
      box(post, lamp, -side * 0.8, 6.16, 0, 1.68, 0.14, 0.2)
      const accent = side > 0 ? cyan : pink
      box(post, accent, -side * 1.53, 6.08, 0, 0.7, 0.16, 0.35)
      box(post, lamp, 0, 0.22, 0, 0.56, 0.28, 0.56)
      box(post, accent, -side * 0.085, 0.88, 0, 0.05, 0.9, 0.12)
      if (d < 88) {
        const light = new T.PointLight(side > 0 ? 0x38a5ff : 0xff3e87, 38, 13)
        light.position.set(-side * 1.6, 3, 0)
        post.add(light)
      }
      scene.add(post)
    }
  }
}

function countryside(scene: T.Scene, route: Route, rng: () => number) {
  const peaks = [0x706e91, 0x5c6482, 0x91839f, 0x414a66].map(color => standard(color))
  const snow = standard(0xb3b9c9)
  const mountain = new T.IcosahedronGeometry(1, 1)
  for (let i = 0; i < 32; i++) {
    const angle = i * Math.PI * 2 / 32
    const radius = 218 + rng() * 105
    const x = Math.sin(angle) * radius
    const z = Math.cos(angle) * radius
    const height = 52 + rng() * 82
    const hill = new T.Mesh(mountain, peaks[i % peaks.length])
    hill.position.set(x, -4, z)
    hill.scale.set(41 + rng() * 54, height, 53 + rng() * 44)
    hill.rotation.y = rng() * Math.PI
    scene.add(hill)
    if (height > 91) {
      const cap = new T.Mesh(mountain, snow)
      cap.position.set(x, height * 0.77 - 4, z)
      cap.scale.set(hill.scale.x * 0.49, height * 0.23, hill.scale.z * 0.49)
      cap.rotation.y = hill.rotation.y
      scene.add(cap)
    }
  }
  const trunk = standard(0x4f413d)
  const leaves = [0x233e40, 0x2d4d46, 0x375b4e].map(color => standard(color))
  for (let i = 0; i < 290; i++) {
    const x = rng() * 425 - 253
    const z = rng() * 400 - 215
    if (route.points.some(point => (point.x - x) ** 2 + (point.z - z) ** 2 < 15 ** 2)) continue
    const size = 1.5 + rng() * 5
    box(scene, trunk, x, size * 0.15, z, 0.35, size * 0.45, 0.35)
    for (let level = 0; level < 2; level++) {
      const crown = new T.Mesh(cone, leaves[i % leaves.length])
      crown.position.set(x, size * (0.48 + 0.28 * level), z)
      crown.scale.set(size * (0.3 - level * 0.08), size * 0.85, size * (0.3 - level * 0.08))
      scene.add(crown)
    }
  }
  for (const side of [-1, 1]) {
    const stands = new T.Group()
    const { point, yaw } = route.frame(27, side * 15)
    stands.position.copy(point)
    stands.rotation.y = yaw
    const concrete = standard(0x363f52)
    const seat = standard(side === 1 ? 0x315ab4 : 0xa34146)
    for (let row = 0; row < 5; row++) {
      box(stands, concrete, side * row * 0.84, 0.25 + row * 0.31, 0, 0.84, 0.5, 31)
      for (let i = -18; i <= 18; i++) {
        box(stands, i % 7 === 0 ? concrete : seat, side * row * 0.84, 0.59 + row * 0.31, i * 0.81, 0.57, 0.26, 0.62)
      }
    }
    box(stands, standard(0x293044), side * 2, 4.8, 0, 5.9, 0.24, 32)
    for (const z of [-15, 0, 15]) box(stands, concrete, side * 4.6, 2.8, z, 0.2, 4, 0.2)
    scene.add(stands)
  }
}

function gantry(scene: T.Scene, track: Track, route: Route) {
  const { point, yaw } = route.frame(startLine)
  const gate = new T.Group()
  gate.position.copy(point)
  gate.rotation.y = yaw
  const city = track.id === 'city'
  const structure = standard(0x212137)
  const accent = glow(city ? 0x54c7ff : 0xff673e)
  for (const side of [-1, 1]) {
    box(gate, structure, side * 9.65, 3.1, 0, 0.72, 6.2, 0.88)
    box(gate, accent, side * 9.35, 3, 0.47, 0.075, 5.7, 0.1)
  }
  box(gate, structure, 0, 6.3, 0, 20, 1.52, 0.86)
  box(gate, accent, 0, 7.08, 0.47, 20, 0.06, 0.08)
  box(gate, accent, 0, 5.53, 0.47, 20, 0.06, 0.08)
  const sign = canvasTexture(768, 96, ctx => {
    ctx.fillStyle = '#12182e'
    ctx.fillRect(0, 0, 768, 96)
    ctx.fillStyle = city ? '#a1e6ff' : '#ffb597'
    ctx.font = 'italic 800 54px system-ui'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(track.name.toUpperCase(), 384, 47)
    for (const start of [22, 640]) {
      for (let i = 0; i < 5; i++) {
        ctx.beginPath()
        const x = start + i * 20
        ctx.moveTo(x, 72)
        ctx.lineTo(x + 17, 24)
        ctx.lineTo(x + 26, 24)
        ctx.lineTo(x + 9, 72)
        ctx.fill()
      }
    }
  })
  const panel = new T.Mesh(new T.PlaneGeometry(13.5, 1.4), new T.MeshBasicMaterial({ map: sign }))
  panel.position.set(0, 6.3, 0.45)
  gate.add(panel)
  scene.add(gate)
}

export function createWorld(track: Track) {
  const city = track.id === 'city'
  const route = createRoute(track)
  const scene = new T.Scene()
  const rng = seededRandom(city ? 61 : 83)
  sky(scene, city)
  scene.add(new T.HemisphereLight(city ? 0xaac8ff : 0xe3e7ff, city ? 0x745279 : 0x957562, city ? 2.3 : 2.65))
  const sun = new T.DirectionalLight(city ? 0xff91b8 : 0xffbb8a, city ? 1.6 : 2.35)
  sun.position.set(-65, 40, -118)
  scene.add(sun)
  const rim = new T.DirectionalLight(0x76bcff, 1.6)
  rim.position.set(28, 22, 54)
  scene.add(rim)
  box(scene, standard(city ? 0x252840 : 0x3f604c), 0, -0.18, 0, 1460, 0.2, 1460)
  ribbon(scene, route, standard(city ? 0x484557 : 0x62636b), -10.4, 10.4, -0.015)
  ribbon(scene, route, asphalt(city), -roadHalf, roadHalf, 0)
  const white = standard(city ? 0xb5b4cb : 0xc6c8cb)
  const curb = standard(city ? 0x5279dd : 0xbf3d36)
  const rail = standard(city ? 0x545775 : 0x73798a)
  const line = glow(city ? 0xd7d6ef : 0xe1d8cc)
  for (const side of [-1, 1]) {
    const [left, right] = [side * (roadHalf - 0.12), side * (roadHalf + 0.53)].sort((a, b) => a - b)
    ribbon(scene, route, white, left, right, 0.033)
    for (let d = 0; d < route.length; d += 6) ribbon(scene, route, curb, left, right, 0.044, d, Math.min(d + 3, route.length))
    const [inner, outer] = [side * 9.45, side * 9.74].sort((a, b) => a - b)
    ribbon(scene, route, rail, inner, outer, 0.69)
    for (let d = 0; d < route.length; d += 4.7) {
      const { point, yaw } = route.frame(d, side * 9.59)
      box(scene, rail, point.x, 0.34, point.z, 0.23, 0.72, 0.25).rotation.y = yaw
      const next = route.frame(d + 4.7, side * 9.59).point
      const center = point.clone().lerp(next, 0.5)
      box(scene, rail, center.x, 0.62, center.z, 0.16, 0.18, point.distanceTo(next))
        .rotation.y = Math.atan2(point.x - next.x, point.z - next.z)
    }
  }
  for (let d = 1; d < route.length - 5; d += 11) ribbon(scene, route, white, -0.08, 0.08, 0.02, d, d + 5)
  for (let row = 0; row < 2; row++) {
    const rowEnd = startLine + row * 0.6
    for (let x = 0; x < 18; x++) {
      if ((x + row) % 2) continue
      const left = -roadHalf + x * roadHalf / 9
      ribbon(scene, route, line, left, left + roadHalf / 9, 0.026, rowEnd - 0.6, rowEnd)
    }
  }
  gantry(scene, track, route)
  if (city) cityscape(scene, route, rng)
  else countryside(scene, route, rng)
  batchScenery(scene)
  const updateScenery = city ? createCityKaiju(scene) : undefined
  return { scene, route, updateScenery }
}

function batchScenery(scene: T.Scene) {
  const batches = new Map<T.Material, T.Mesh[]>()
  scene.updateMatrixWorld(true)
  scene.traverse(object => {
    if (!(object instanceof T.Mesh) || Array.isArray(object.material) || object.material instanceof T.ShaderMaterial) return
    const batch = batches.get(object.material) ?? []
    batch.push(object)
    batches.set(object.material, batch)
  })
  for (const [material, meshes] of batches) {
    if (meshes.length < 2) continue
    const geometries = meshes.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
      return geometry.applyMatrix4(mesh.matrixWorld)
    })
    const combined = mergeGeometries(geometries)
    for (const geometry of geometries) geometry.dispose()
    if (!combined) continue
    for (const mesh of meshes) mesh.removeFromParent()
    scene.add(new T.Mesh(combined, material))
  }
}
