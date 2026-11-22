import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const tracks = [
  {
    id: 'city',
    name: 'Night Shift',
    location: 'Stadtstrecke',
    subtitle: 'Großstadt bei Nacht',
    points: [[0, 105], [0, -15], [2, -103], [65, -150], [148, -130], [172, -49], [134, 3], [78, 35], [108, 109], [49, 170], [-2, 156]],
  },
  {
    id: 'circuit',
    name: 'Alpine Ring',
    location: 'Rennstrecke',
    subtitle: 'Rundkurs in den Alpen',
    points: [[0, 100], [0, -30], [-12, -111], [-84, -134], [-129, -75], [-93, -22], [-141, 45], [-100, 121], [-55, 161], [-5, 153]],
  },
] as const

export type Track = (typeof tracks)[number]
export const roadHalf = 8.6
const samples = 720

export function createRoute(track: Track) {
  const curve = new T.CatmullRomCurve3(track.points.map(([x, z]) => new T.Vector3(x, 0, z)), true)
  curve.arcLengthDivisions = 1600
  const length = curve.getLength()
  const points = curve.getSpacedPoints(samples)
  const step = length / samples

  function frame(distance: number, lateral = 0) {
    const index = T.MathUtils.euclideanModulo(distance, length) / step
    const i = Math.min(Math.floor(index), samples - 1)
    const direction = points[i + 1].clone().sub(points[(i + samples - 1) % samples])
      .lerp(points[(i + 2) % samples].clone().sub(points[i]), index - i).normalize()
    const right = new T.Vector3(-direction.z, 0, direction.x)
    const point = points[i].clone().lerp(points[i + 1], index - i).addScaledVector(right, lateral)
    return { point, direction, right, yaw: Math.atan2(-direction.x, -direction.z) }
  }

  return { length, points, step, frame }
}

export type Route = ReturnType<typeof createRoute>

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
  scene.fog = new T.FogExp2(city ? 0x575586 : 0x9c8fa8, city ? 0.0062 : 0.0026)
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

function facade(seed: number, hue: number) {
  const rng = seededRandom(seed)
  const map = canvasTexture(64, 128, ctx => {
    ctx.fillStyle = `hsl(${hue} 29% 19%)`
    ctx.fillRect(0, 0, 64, 128)
    for (let y = 3; y < 124; y += 9) {
      ctx.fillStyle = 'rgba(4,8,20,.35)'
      ctx.fillRect(0, y + 6, 64, 2)
      for (let x = 4; x < 62; x += 10) {
        const lit = rng() > 0.64
        ctx.fillStyle = lit ? (rng() > 0.66 ? '#ffd49a' : '#85badb') : '#16203b'
        ctx.globalAlpha = lit ? 0.55 + rng() * 0.45 : 1
        ctx.fillRect(x, y, 6, 4)
        ctx.globalAlpha = 1
      }
    }
  })
  return new T.MeshBasicMaterial({ map, color: 0xbac0db })
}

function cityscape(scene: T.Scene, route: Route, rng: () => number) {
  const facades = [224, 251, 215, 271, 232].map((hue, i) => facade(76 + i * 2, hue))
  const roof = standard(0x252944)
  const neon = [glow(0x32d8ff), glow(0xff4d91), glow(0x8977ff)]
  const lamp = standard(0x38364f)
  for (let x = -165; x < 260; x += 20) {
    for (let z = -224; z < 228; z += 24) {
      const px = x + rng() * 9
      const pz = z + rng() * 9
      const distance = Math.sqrt(Math.min(...route.points.filter((_, i) => i % 5 === 0)
        .map(point => (point.x - px) ** 2 + (point.z - pz) ** 2)))
      if (distance < 21 || rng() < 0.17) continue
      const width = 9 + rng() * 10
      const depth = 9 + rng() * 11
      const height = distance < 37 ? 12 + rng() * 25 : 18 + rng() * 52
      const face = facades[Math.floor(rng() * facades.length)]
      box(scene, face, px, height / 2 - 0.1, pz, width, height, depth)
      box(scene, roof, px, height, pz, width + 0.24, 0.5, depth + 0.24)
      if (rng() > 0.53) {
        const accent = neon[Math.floor(rng() * neon.length)]
        box(scene, accent, px, height - 0.9, pz + depth / 2 + 0.06, width, 0.12, 0.1)
        box(scene, accent, px + width / 2 + 0.06, height - 0.9, pz, 0.1, 0.12, depth)
      }
    }
  }
  for (let d = 9; d < route.length; d += 22) {
    for (const side of [-1, 1]) {
      const { point, yaw } = route.frame(d + (side === 1 ? 5 : 0), side * 10.6)
      const post = new T.Group()
      post.position.copy(point)
      post.rotation.y = yaw
      box(post, lamp, 0, 3.1, 0, 0.16, 6.2, 0.16)
      box(post, lamp, -side * 0.8, 6.16, 0, 1.68, 0.14, 0.2)
      box(post, neon[side > 0 ? 0 : 1], -side * 1.53, 6.08, 0, 0.56, 0.13, 0.29)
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
  const { point, yaw } = route.frame(19)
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
    for (let x = 0; x < 18; x++) {
      if ((x + row) % 2) continue
      const left = -roadHalf + x * roadHalf / 9
      ribbon(scene, route, line, left, left + roadHalf / 9, 0.026, 18.4 + row * 0.6, 19 + row * 0.6)
    }
  }
  gantry(scene, track, route)
  if (city) cityscape(scene, route, rng)
  else countryside(scene, route, rng)
  batchScenery(scene)
  return { scene, route }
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
