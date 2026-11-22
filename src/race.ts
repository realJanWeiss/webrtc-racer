import * as T from 'three'
import { createBike } from './bike'
import { RaceAudio } from './race-audio'
import { createWorld, roadHalf, tracks } from './tracks'
import type { Route } from './tracks'

const startLine = 19
const maxSpeed = 76
const wallSpeed = 24
const curbEdge = roadHalf - 0.45
export const laps = 3
export const colors = ['#67d8ff', '#ff547f', '#ffd264', '#ad8bff']

type Phase = 'ready' | 'countdown' | 'racing' | 'paused' | 'finished'
type Rider = {
  bike: ReturnType<typeof createBike>
  distance: number
  lateral: number
  speed: number
  finish: number | null
}
type World = ReturnType<typeof createWorld> & { riders: Rider[] }

export type RaceState = {
  phase: Phase
  speed: number
  lap: number
  position: number
  time: number
  count: string
  riders: Rider[]
  route: Route
}

export const getRouteDistance = (distance: number) => distance + startLine

export class Race {
  readonly renderer: T.WebGLRenderer
  readonly input = new Set<string>()
  private readonly audio = new RaceAudio()
  private readonly camera = new T.PerspectiveCamera(49, 1, 0.12, 1200)
  private readonly worlds: World[]
  private world: World
  private phase: Phase = 'ready'
  private resumePhase: 'countdown' | 'racing' = 'racing'
  private time = 0
  private countdown = 0
  private previous = 0
  private lastUpdate = 0
  private playerHeading = 0
  private turnRate = 0
  private barrier: -1 | 0 | 1 = 0
  private readonly riderContacts = new Set<Rider>()
  private resetCamera = true
  private cameraTarget = new T.Vector3()
  private readonly onState: (state: RaceState) => void

  constructor(canvas: HTMLCanvasElement, onState: (state: RaceState) => void) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
    this.onState = onState
    this.worlds = tracks.map(track => {
      const world = createWorld(track)
      const riders = colors.map((color, i) => {
        const bike = createBike(Number(color.replace('#', '0x')), i === 0)
        world.scene.add(bike.node)
        return { bike, distance: 0, lateral: 0, speed: 0, finish: null }
      })
      return { ...world, riders }
    })
    this.world = this.worlds[0]
    this.select(0)
    new ResizeObserver(() => this.resize()).observe(canvas)
  }

  start() {
    this.audio.unlock()
    this.resetGrid()
    this.phase = 'countdown'
    this.countdown = 3
    this.publish()
  }

  select(index: number) {
    this.world = this.worlds[index]
    this.phase = 'ready'
    this.input.clear()
    this.resetGrid()
    this.publish()
  }

  togglePause() {
    if (this.phase === 'paused') {
      this.audio.unlock()
      this.phase = this.resumePhase
    } else if (this.phase === 'racing' || this.phase === 'countdown') {
      this.resumePhase = this.phase
      this.phase = 'paused'
    }
    this.input.clear()
    this.publish()
  }

  blur() {
    this.input.clear()
    if (this.phase === 'racing' || this.phase === 'countdown') this.togglePause()
  }

  thumbnails() {
    const preview = new T.PerspectiveCamera(51, 2.25, 0.1, 1200)
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(450, 200, false)
    return this.worlds.map(world => {
      const { point, direction, right } = world.route.frame(6)
      preview.position.copy(point).addScaledVector(direction, -6).addScaledVector(right, 5)
      preview.position.y = 7.5
      const target = point.clone().addScaledVector(direction, 28)
      target.y = 3.1
      const visibility = world.riders.map(rider => rider.bike.node.visible)
      world.riders.forEach(rider => { rider.bike.node.visible = false })
      preview.lookAt(target)
      this.renderer.render(world.scene, preview)
      const image = this.renderer.domElement.toDataURL('image/webp', 0.87)
      world.riders.forEach((rider, i) => { rider.bike.node.visible = visibility[i] })
      return image
    })
  }

  run() {
    this.resize()
    this.renderer.setAnimationLoop((now: number) => {
      const dt = Math.min((now - (this.previous || now)) / 1000, 0.05)
      this.previous = now
      const active = this.phase === 'countdown' || this.phase === 'racing'
      if (!active && !this.resetCamera) return
      if (this.phase === 'countdown') {
        this.countdown -= dt
        if (this.countdown <= 0) this.phase = 'racing'
      } else if (this.phase === 'racing') {
        this.update(dt)
      }
      if (active && (now - this.lastUpdate > 40 || this.phase === 'finished')) {
        this.publish()
        this.lastUpdate = now
      }
      this.render(dt)
    })
  }

  private resize() {
    const canvas = this.renderer.domElement
    const { clientWidth, clientHeight } = canvas
    if (!clientWidth || !clientHeight) return
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
    this.renderer.setSize(clientWidth, clientHeight, false)
    this.resetCamera = true
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
  }

  private resetGrid() {
    const grid = [[-9.6, 1.35], [-3, -2.45], [-6.9, 3.25], [-12, -1.9]]
    this.world.riders.forEach((rider, i) => {
      const [distance, lateral] = grid[i]
      Object.assign(rider, { distance, lateral, speed: 0, finish: null })
      this.place(rider, 0, 0)
    })
    this.time = 0
    this.playerHeading = 0
    this.turnRate = 0
    this.barrier = 0
    this.riderContacts.clear()
    this.resetCamera = true
  }

  private place(rider: Rider, lean: number, dt: number, heading = 0) {
    const frame = this.world.route.frame(getRouteDistance(rider.distance), rider.lateral)
    rider.bike.node.position.copy(frame.point)
    rider.bike.node.rotation.y = frame.yaw - heading
    rider.bike.body.rotation.z = T.MathUtils.damp(rider.bike.body.rotation.z, lean, 10, dt || 1)
    for (const wheel of rider.bike.wheels) wheel.rotation.x -= rider.speed * dt / 0.63
  }

  private drive(player: Rider, route: Route, dt: number) {
    const steering = +this.input.has('ArrowRight') - +this.input.has('ArrowLeft')
    const gas = this.input.has('ArrowUp')
    const brake = this.input.has('ArrowDown')
    const roadDistance = getRouteDistance(player.distance)
    const frame = route.frame(roadDistance)
    const speedRatio = player.speed / maxSpeed
    const maxTurnRate = Math.min(2.55, 0.9 + player.speed * 0.052)
    this.turnRate = T.MathUtils.damp(this.turnRate, steering * maxTurnRate, 11, dt)
    const heading = T.MathUtils.clamp(this.playerHeading + this.turnRate * dt, -1.35, 1.35)
    this.playerHeading = heading

    const onCurb = Math.abs(player.lateral) > curbEdge
    const accel = brake ? -37 : gas ? 27 - 21 * speedRatio ** 1.4 : -8.5
    player.speed = T.MathUtils.clamp(player.speed + (accel - (onCurb ? 7 : 0)) * dt, 0, maxSpeed)
    const travel = player.speed * dt
    if (travel === 0) {
      if (heading * this.barrier < 0) this.barrier = 0
      return 0
    }
    const forward = Math.cos(heading) * travel
    const position = frame.point.clone().addScaledVector(frame.direction, forward)
      .addScaledVector(frame.right, player.lateral + Math.sin(heading) * travel)

    // Project the bike's movement onto the road to measure lap progress.
    let progress = forward
    for (let i = 0; i < 2; i++) {
      const next = route.frame(roadDistance + progress)
      progress = Math.max(0, progress + position.clone().sub(next.point).dot(next.direction))
    }
    const next = route.frame(roadDistance + progress)
    const lateral = position.sub(next.point).dot(next.right)
    const roadTurn = Math.atan2(next.direction.dot(frame.right), next.direction.dot(frame.direction))
    this.playerHeading = T.MathUtils.clamp(heading - roadTurn, -1.35, 1.35)
    const wall = roadHalf + 0.33
    if (Math.abs(lateral) >= wall) {
      const side = lateral > 0 ? 1 : -1
      if (this.barrier !== side) {
        this.audio.impact('barrier', player.speed / maxSpeed)
        player.speed *= 0.62
        if (this.playerHeading * side > 0) this.playerHeading *= 0.55
      }
      this.barrier = side
      player.lateral = side * wall
      player.speed -= Math.min(Math.max(0, player.speed - wallSpeed), 52 * dt)
      if (this.playerHeading * side > 0) {
        this.playerHeading = T.MathUtils.damp(this.playerHeading, 0, 4, dt)
      }
    } else {
      this.barrier = 0
      player.lateral = lateral
    }
    return progress
  }

  private update(dt: number) {
    const { route, riders } = this.world
    const [player, ...opponents] = riders
    const previousTime = this.time
    this.time += dt
    const progress = this.drive(player, route, dt)
    const finish = route.length * laps
    const advance = (rider: Rider, movement: number) => {
      const remaining = finish - rider.distance
      rider.distance += movement
      if (rider.finish === null && movement >= remaining) {
        rider.finish = previousTime + dt * remaining / movement
      }
    }
    advance(player, progress)
    for (const [index, rider] of opponents.entries()) {
      const distance = getRouteDistance(rider.distance)
      const a = route.frame(distance).direction
      const b = route.frame(distance + 19).direction
      const turn = a.angleTo(b)
      const base = [65, 61.5, 58][index]
      const targetSpeed = Math.max(37, base - turn * 61 + Math.sin(distance / 49 + index * 2) * 3)
      rider.speed = T.MathUtils.damp(rider.speed, targetSpeed, rider.speed < targetSpeed ? 0.77 : 2.4, dt)
      let lane = [-2.85, 2.6, -0.36][index] + Math.sin(distance / 38 + index * 2) * 1.06
      const gap = T.MathUtils.euclideanModulo(rider.distance - player.distance + route.length / 2, route.length) - route.length / 2
      if (Math.abs(gap) < 13 && Math.abs(lane - player.lateral) < 1.35) {
        lane += lane >= player.lateral ? 1.9 : -1.9
      }
      rider.lateral = T.MathUtils.damp(rider.lateral, lane, 2.4, dt)
      if (Math.abs(gap) < 2.1 && Math.abs(rider.lateral - player.lateral) < 0.9) {
        if (!this.riderContacts.has(rider)) {
          const relativeSpeed = Math.abs(player.speed - rider.speed)
          this.audio.impact('rider', 0.12 + relativeSpeed / maxSpeed)
          this.riderContacts.add(rider)
        }
        player.speed = Math.max(0, player.speed - 22 * dt)
        this.playerHeading += (player.lateral >= rider.lateral ? 1 : -1) * 0.85 * dt
      } else {
        this.riderContacts.delete(rider)
      }
      advance(rider, rider.speed * dt)
      this.place(rider, T.MathUtils.clamp(b.dot(route.frame(distance).right) * -1.2, -0.49, 0.49), dt)
    }
    const playerLean = -this.turnRate * 0.15 * Math.min(player.speed / 14, 1)
    this.place(player, playerLean, dt, this.playerHeading)
    if (player.finish !== null) {
      this.phase = 'finished'
      this.time = player.finish
      this.input.clear()
    }
  }

  private render(dt: number) {
    const player = this.world.riders[0]
    const { route, scene } = this.world
    const startView = this.phase === 'ready' || this.phase === 'finished'
    const speedRatio = player.speed / maxSpeed
    const distance = getRouteDistance(player.distance)
    const frame = route.frame(distance, player.lateral)
    const cameraHeading = this.playerHeading * 0.4
    const cameraDirection = frame.direction.clone().multiplyScalar(Math.cos(cameraHeading))
      .addScaledVector(frame.right, Math.sin(cameraHeading))
    const cameraPosition = frame.point.clone().addScaledVector(cameraDirection, -6.35 - speedRatio * 1.85)
    cameraPosition.y = 3.3 + speedRatio * 0.6
    const ahead = route.frame(distance + 18 + 8 * speedRatio, player.lateral * 0.38)
    const look = ahead.point
    look.y = 2.35
    const smoothing = this.resetCamera ? 1 : 1 - Math.exp(-dt * 13)
    this.camera.position.lerp(cameraPosition, smoothing)
    this.cameraTarget.lerp(look, smoothing)
    this.camera.lookAt(this.cameraTarget)
    const offset = startView && this.camera.aspect > 1.36 ? -9.2 : 0
    this.camera.filmOffset = this.resetCamera ? offset : T.MathUtils.damp(this.camera.filmOffset, offset, 6, dt)
    this.camera.fov = 49 + speedRatio * 8
    this.camera.updateProjectionMatrix()
    this.resetCamera = false
    this.renderer.render(scene, this.camera)
  }

  private publish() {
    const { riders, route } = this.world
    const player = riders[0]
    const count = this.phase === 'countdown' ? String(Math.ceil(this.countdown)) : this.phase === 'racing' && this.time < 0.66 ? 'LOS!' : ''
    const braking = this.phase === 'racing' && this.input.has('ArrowDown')
    const ahead = riders.slice(1).filter(rider => {
      if (player.finish !== null) return rider.finish !== null && rider.finish <= player.finish
      return rider.distance > player.distance
    })
    const lap = Math.min(laps, Math.floor(Math.max(0, player.distance) / route.length) + 1)
    this.audio.update({
      phase: this.phase,
      count,
      lap,
      finalLap: lap === laps,
      won: ahead.length === 0,
      speedRatio: player.speed / maxSpeed,
      throttle: !braking && this.input.has('ArrowUp'),
      braking,
      onCurb: Math.abs(player.lateral) > curbEdge,
      scraping: this.barrier !== 0,
    })
    this.onState({
      phase: this.phase,
      speed: Math.round(player.speed * 3.6),
      lap,
      position: ahead.length + 1,
      time: this.time,
      count,
      riders,
      route,
    })
  }
}
