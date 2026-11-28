import type { RaceState } from './race'
import { getRouteDistance, type Route } from './route'
import { riderSlots } from './game-config'

function layoutRoute(route: Route, width: number, height: number) {
  const xs = route.points.map(point => point.x)
  const zs = route.points.map(point => point.z)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  const centerX = (minX + maxX) / 2
  const centerZ = (minZ + maxZ) / 2
  const scale = Math.min((width - 32) / (maxZ - minZ), (height - 28) / (maxX - minX))
  const project = (x: number, z: number): [number, number] => [
    width / 2 + (z - centerZ) * scale,
    height / 2 - (x - centerX) * scale,
  ]

  const path = new Path2D()
  route.points.forEach(({ x, z }, index) => {
    if (index === 0) path.moveTo(...project(x, z))
    else path.lineTo(...project(x, z))
  })
  path.closePath()
  const start = route.frame(getRouteDistance(0)).point
  return { route, project, path, start: project(start.x, start.z) }
}

export class Minimap {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private layout?: ReturnType<typeof layoutRoute>

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
  }

  draw({ route, riders, slot }: Pick<RaceState, 'route' | 'riders' | 'slot'>) {
    const { width, height } = this.canvas
    if (this.layout?.route !== route) this.layout = layoutRoute(route, width, height)
    const { path, project, start: [startX, startY] } = this.layout
    const { ctx } = this
    ctx.clearRect(0, 0, width, height)
    ctx.strokeStyle = '#4c6888'
    ctx.lineWidth = 4
    ctx.lineJoin = 'round'
    ctx.stroke(path)
    ctx.fillStyle = '#e4e9f9'
    ctx.fillRect(startX - 1.4, startY - 5.5, 2.8, 11)
    for (let i = riders.length - 1; i >= 0; i--) {
      const rider = riders[i]
      if (!rider.active) continue
      const { point } = route.frame(getRouteDistance(rider.distance), rider.lateral * 2)
      ctx.beginPath()
      ctx.arc(...project(point.x, point.z), i === slot ? 5.4 : 3.7, 0, Math.PI * 2)
      ctx.fillStyle = riderSlots[i].color
      ctx.fill()
      if (i === slot) {
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 1.6
        ctx.stroke()
      }
    }
  }
}
