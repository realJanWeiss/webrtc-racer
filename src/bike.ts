import * as T from 'three'

const tire = new T.MeshStandardMaterial({ color: 0x171924, roughness: 0.95 })
const alloy = new T.MeshStandardMaterial({ color: 0x899bb5, roughness: 0.34, metalness: 0.64 })
const dark = new T.MeshStandardMaterial({ color: 0x23283a, roughness: 0.62 })
const suit = new T.MeshStandardMaterial({ color: 0x262d45, roughness: 0.8 })
const visor = new T.MeshStandardMaterial({ color: 0x132038, metalness: 0.65, roughness: 0.18 })
const white = new T.MeshStandardMaterial({ color: 0xe0efff, roughness: 0.36 })
const rearLight = new T.MeshBasicMaterial({ color: 0xff3b62 })
const frontLight = new T.MeshBasicMaterial({ color: 0xb9e8ff })
const sphere = new T.SphereGeometry(1, 16, 12)
const box = new T.BoxGeometry()
const cylinder = new T.CylinderGeometry(1, 1, 1, 16)
const wheelGeometry = new T.TorusGeometry(0.49, 0.145, 10, 28)
const plane = new T.PlaneGeometry(1, 1)
const up = new T.Vector3(0, 1, 0)

function mesh(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  const object = new T.Mesh(geometry, material)
  object.position.set(x, y, z)
  object.scale.set(sx, sy, sz)
  parent.add(object)
  return object
}

function link(parent: T.Object3D, material: T.Material, start: number[], finish: number[], radius: number) {
  const a = new T.Vector3(...start)
  const b = new T.Vector3(...finish)
  const center = a.clone().lerp(b, 0.5)
  const part = mesh(parent, cylinder, material, center.x, center.y, center.z, radius, a.distanceTo(b), radius)
  part.quaternion.setFromUnitVectors(up, b.sub(a).normalize())
}

function gradient(color: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const fill = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  fill.addColorStop(0, color)
  fill.addColorStop(1, 'transparent')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 64, 64)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

let shadowMaterial: T.MeshBasicMaterial | undefined
let haloMaterial: T.SpriteMaterial | undefined

export function createBike(color: number, player = false) {
  const node = new T.Group()
  const body = new T.Group()
  node.add(body)
  const paint = new T.MeshStandardMaterial({ color, roughness: 0.33, metalness: 0.25 })
  shadowMaterial ??= new T.MeshBasicMaterial({ map: gradient('#080610cb'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
  haloMaterial ??= new T.SpriteMaterial({ map: gradient('#ff2357aa'), transparent: true, blending: T.AdditiveBlending, depthWrite: false })
  mesh(node, plane, shadowMaterial, 0, 0.032, 0.04, 2.5, 4.55, 1).rotation.x = -Math.PI / 2

  const wheels = [-1.04, 1.04].map(z => {
    const wheel = new T.Group()
    wheel.position.set(0, 0.63, z)
    body.add(wheel)
    mesh(wheel, wheelGeometry, tire, 0, 0, 0, 1, 1, z > 0 ? 1.49 : 1.08).rotation.y = Math.PI / 2
    mesh(wheel, cylinder, alloy, 0, 0, 0, 0.38, 0.16, 0.38).rotation.z = Math.PI / 2
    mesh(wheel, cylinder, dark, 0, 0, 0, 0.31, 0.19, 0.31).rotation.z = Math.PI / 2
    for (let s = 0; s < 5; s++) {
      const angle = s * Math.PI * 2 / 5
      const spoke = mesh(wheel, box, alloy, 0.106, Math.cos(angle) * 0.18, Math.sin(angle) * 0.18, 0.035, 0.35, 0.037)
      spoke.rotation.x = angle
    }
    return wheel
  })

  mesh(body, box, dark, 0, 0.87, -0.04, 0.62, 0.62, 0.91)
  mesh(body, sphere, paint, 0, 1.35, -0.37, 0.45, 0.4, 0.75).rotation.x = -0.19
  mesh(body, sphere, paint, 0, 1.4, 0.81, 0.46, 0.18, 0.67).rotation.x = -0.12
  mesh(body, sphere, paint, 0, 1.19, -0.98, 0.38, 0.21, 0.69)
  mesh(body, sphere, dark, 0, 1.52, 0.38, 0.34, 0.1, 0.53)
  mesh(body, sphere, visor, 0, 1.62, -1.02, 0.25, 0.36, 0.26).rotation.x = 0.47
  mesh(body, box, frontLight, 0, 1.33, -1.59, 0.48, 0.11, 0.06)
  mesh(body, box, rearLight, 0, 1.42, 1.39, 0.61, 0.126, 0.06)
  mesh(body, box, rearLight, 0, 1.355, 1.33, 0.41, 0.06, 0.13)
  const tail = new T.Sprite(haloMaterial)
  tail.position.set(0, 1.41, 1.49)
  tail.scale.set(1.75, 0.72, 1)
  body.add(tail)

  for (const side of [-1, 1]) {
    link(body, alloy, [side * 0.26, 0.62, -1.12], [side * 0.23, 1.65, -0.68], 0.062)
    link(body, alloy, [side * 0.21, 0.67, 1.08], [side * 0.24, 0.85, 0.09], 0.071)
    link(body, alloy, [side * 0.35, 0.96, 0.5], [side * 0.35, 1.11, 1.23], 0.096)
    mesh(body, cylinder, dark, side * 0.35, 1.11, 1.22, 0.077, 0.021, 0.077).rotation.x = Math.PI / 2
    link(body, dark, [0, 1.67, -0.69], [side * 0.46, 1.72, -0.68], 0.046)

    link(body, suit, [side * 0.22, 1.64, 0.46], [side * 0.42, 1.13, -0.29], 0.15)
    link(body, dark, [side * 0.42, 1.13, -0.29], [side * 0.33, 0.74, 0.41], 0.105)
    mesh(body, sphere, paint, side * 0.42, 1.14, -0.26, 0.1, 0.17, 0.13)
    mesh(body, sphere, dark, side * 0.35, 0.73, 0.37, 0.12, 0.1, 0.22)

    link(body, suit, [side * 0.32, 2.09, -0.14], [side * 0.54, 1.92, -0.37], 0.112)
    link(body, suit, [side * 0.54, 1.92, -0.37], [side * 0.43, 1.72, -0.68], 0.093)
    mesh(body, sphere, paint, side * 0.33, 2.06, -0.15, 0.154, 0.127, 0.16)
    mesh(body, sphere, dark, side * 0.43, 1.73, -0.67, 0.11, 0.085, 0.12)
  }

  mesh(body, sphere, suit, 0, 1.87, 0.18, 0.39, 0.29, 0.53).rotation.x = 0.46
  mesh(body, sphere, paint, 0, 1.98, 0.32, 0.34, 0.23, 0.36).rotation.x = 0.46
  mesh(body, sphere, dark, 0, 2.16, -0.28, 0.15, 0.18, 0.2)
  mesh(body, sphere, player ? white : paint, 0, 2.32, -0.35, 0.265, 0.28, 0.31)
  mesh(body, sphere, visor, 0, 2.31, -0.51, 0.247, 0.127, 0.203)
  mesh(body, sphere, player ? paint : white, 0, 2.39, -0.35, 0.062, 0.226, 0.312)
  return { node, body, wheels }
}
