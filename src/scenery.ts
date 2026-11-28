import * as T from 'three'
import type { Route } from './route'

export const standard = (color: T.ColorRepresentation, roughness = 0.85) => new T.MeshStandardMaterial({ color, roughness })
export const glow = (color: T.ColorRepresentation) => new T.MeshBasicMaterial({ color })
const cube = new T.BoxGeometry()

export function box(parent: T.Object3D, material: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new T.Mesh(cube, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  parent.add(mesh)
  return mesh
}

export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

export function ribbon(parent: T.Object3D, route: Route, material: T.Material, left: number, right: number, y: number, start = 0, end = route.length) {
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
