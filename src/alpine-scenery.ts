import * as T from 'three'
import type { Route } from './route'
import { box, standard } from './scenery'

const cone = new T.ConeGeometry(1, 1, 7)

export function addAlpineScenery(scene: T.Scene, route: Route, rng: () => number) {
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
