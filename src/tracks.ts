import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { addAlpineScenery } from './alpine-scenery'
import { createCityKaiju } from './city-kaiju'
import { addCityScenery } from './city-scenery'
import { createRoute, roadHalf, startLine } from './route'
import type { Track } from './game-config'
import type { Route } from './route'
import { box, canvasTexture, glow, ribbon, seededRandom, standard } from './scenery'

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

function addRoad(scene: T.Scene, route: Route, city: boolean) {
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
}

function addLighting(scene: T.Scene, city: boolean) {
  sky(scene, city)
  scene.add(new T.HemisphereLight(city ? 0xaac8ff : 0xe3e7ff, city ? 0x745279 : 0x957562, city ? 2.3 : 2.65))
  const sun = new T.DirectionalLight(city ? 0xff91b8 : 0xffbb8a, city ? 1.6 : 2.35)
  sun.position.set(-65, 40, -118)
  scene.add(sun)
  const rim = new T.DirectionalLight(0x76bcff, 1.6)
  rim.position.set(28, 22, 54)
  scene.add(rim)
}

export function createWorld(track: Track) {
  const city = track.id === 'city'
  const route = createRoute(track)
  const scene = new T.Scene()
  const rng = seededRandom(city ? 61 : 83)
  addLighting(scene, city)
  box(scene, standard(city ? 0x252840 : 0x3f604c), 0, -0.18, 0, 1460, 0.2, 1460)
  addRoad(scene, route, city)
  gantry(scene, track, route)
  if (city) addCityScenery(scene, route, rng)
  else addAlpineScenery(scene, route, rng)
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
