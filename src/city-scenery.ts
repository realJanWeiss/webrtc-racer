import * as T from 'three'
import { kaijuPatrol } from './city-kaiju'
import type { Route } from './route'
import { box, canvasTexture, glow, ribbon, seededRandom, standard } from './scenery'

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

export function addCityScenery(scene: T.Scene, route: Route, rng: () => number) {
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

  function addLandmarks() {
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
  }

  function addStationCanopy() {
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
  }

  function fillCityBlocks() {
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
  }

  function addSidewalksAndLights() {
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

  addLandmarks()
  addStationCanopy()
  fillCityBlocks()
  addSidewalksAndLights()
}
