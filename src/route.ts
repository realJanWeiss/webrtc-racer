import * as T from 'three'
import type { Track } from './game-config'

export const roadHalf = 8.6
export const startLine = 19
export const getRouteDistance = (distance: number) => distance + startLine
const samples = 720

export function createRoute(track: Track) {
  const curve = new T.CatmullRomCurve3(track.points.map(([x, z]) => new T.Vector3(x, 0, z)), true)
  curve.arcLengthDivisions = 1600
  const length = curve.getLength()
  const points = curve.getSpacedPoints(samples)
  const step = length / samples
  // The last sampled point closes the loop and duplicates the first.
  const tangents = points.slice(0, samples).map((_, i) =>
    points[i + 1].clone().sub(points[(i + samples - 1) % samples]),
  )

  function frame(distance: number, lateral = 0) {
    const index = T.MathUtils.euclideanModulo(distance, length) / step
    const i = Math.min(Math.floor(index), samples - 1)
    const direction = tangents[i].clone().lerp(tangents[(i + 1) % samples], index - i).normalize()
    const right = new T.Vector3(-direction.z, 0, direction.x)
    const point = points[i].clone().lerp(points[i + 1], index - i).addScaledVector(right, lateral)
    return { point, direction, right, yaw: Math.atan2(-direction.x, -direction.z) }
  }

  return { length, points, step, frame }
}

export type Route = ReturnType<typeof createRoute>
