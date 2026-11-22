import * as T from 'three'
import { createBike } from './bike'
import { RaceAudio } from './race-audio'
import { createHandling, curbGripLoss, drive, maxSpeed, physicsStep, riderContact, routeGap } from './physics'
import { createWorld, tracks } from './tracks'
import type { Route } from './tracks'

const startLine = 19
export const laps = 3
export const colors = ['#67d8ff', '#ff547f', '#ffd264', '#ad8bff']

type Phase = 'ready' | 'countdown' | 'racing' | 'paused' | 'finished'
type RiderPose = {
  distance: number
  lateral: number
  speed: number
  lean: number
  pitch: number
  heading: number
  wheelAngle: number
}
type Rider = RiderPose & {
  bike: ReturnType<typeof createBike>
  previousPose: RiderPose
  finish: number | null
}
type World = ReturnType<typeof createWorld> & { riders: Rider[] }

export type RaceState = {
  phase: Phase
  waitingForLandscape: boolean
  speed: number
  lap: number
  position: number
  time: number
  count: string
  riders: Rider[]
  route: Route
}

export const getRouteDistance = (distance: number) => distance + startLine

function gridPose(distance = 0, lateral = 0): RiderPose {
  return { distance, lateral, speed: 0, lean: 0, pitch: 0, heading: 0, wheelAngle: 0 }
}

export class Race {
  readonly renderer: T.WebGLRenderer
  readonly input = new Set<string>()
  readonly touchInput = new Set<string>()
  touchSteering = 0
  private readonly audio = new RaceAudio()
  private readonly camera = new T.PerspectiveCamera(49, 1, 0.12, 1200)
  private readonly worlds: World[]
  private world: World
  private phase: Phase = 'ready'
  private resumePhase: 'countdown' | 'racing' = 'racing'
  private portrait = false
  private time = 0
  private countdown = 0
  private previous: number | undefined
  private lastUpdate = 0
  private accumulator = 0
  private handling = createHandling()
  private previousTravelHeading = 0
  private readonly riderContacts = new Set<Rider>()
  private resetCamera = true
  private readonly cameraOffset = new T.Vector3()
  private readonly cameraLookOffset = new T.Vector3()
  private readonly onState: (state: RaceState) => void

  private isPressed(key: string) {
    return this.input.has(key) || this.touchInput.has(key)
  }

  constructor(canvas: HTMLCanvasElement, onState: (state: RaceState) => void) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
    this.onState = onState
    this.worlds = tracks.map(track => {
      const world = createWorld(track)
      const riders = colors.map((color, i) => {
        const bike = createBike(Number(color.replace('#', '0x')), i === 0)
        world.scene.add(bike.node)
        return { ...gridPose(), bike, previousPose: gridPose(), finish: null }
      })
      return { ...world, riders }
    })
    this.world = this.worlds[0]
    this.select(0)
    new ResizeObserver(() => this.resize()).observe(canvas)
  }

  start(portrait: boolean) {
    this.audio.unlock()
    this.resetGrid()
    this.portrait = portrait
    this.phase = 'countdown'
    this.countdown = 3
    this.publish()
  }

  setPortrait(portrait: boolean) {
    this.portrait = portrait
    if (this.phase !== 'countdown' && this.phase !== 'racing') return
    this.previous = undefined
    this.input.clear()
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
    this.previous = undefined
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
      const dt = Math.min((now - (this.previous ?? now)) / 1000, 0.1)
      this.previous = now
      const active = !this.portrait && (this.phase === 'countdown' || this.phase === 'racing')
      if (!active && !this.resetCamera) return
      let raceTime = dt
      if (active && this.phase === 'countdown') {
        this.countdown -= dt
        raceTime = Math.max(0, -this.countdown)
        if (this.countdown <= 0) this.phase = 'racing'
      }
      if (active && this.phase === 'racing') {
        this.accumulator += raceTime
        while (this.accumulator >= physicsStep && this.phase === 'racing') {
          this.update(physicsStep)
          this.accumulator -= physicsStep
        }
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
      const pose = gridPose(distance, lateral)
      Object.assign(rider, pose, { finish: null })
      Object.assign(rider.previousPose, pose)
      rider.bike.body.rotation.set(0, 0, 0)
    })
    this.time = 0
    this.handling = createHandling()
    this.previousTravelHeading = 0
    this.accumulator = 0
    this.previous = undefined
    this.riderContacts.clear()
    this.resetCamera = true
  }

  private place(rider: Rider, blend: number, dt: number) {
    const { bike, previousPose } = rider
    const { lerp, damp } = T.MathUtils
    const distance = getRouteDistance(lerp(previousPose.distance, rider.distance, blend))
    const lateral = lerp(previousPose.lateral, rider.lateral, blend)
    const frame = this.world.route.frame(distance, lateral)
    const heading = lerp(previousPose.heading, rider.heading, blend)
    bike.node.position.copy(frame.point)
    bike.node.rotation.y = frame.yaw - heading
    bike.body.rotation.z = damp(bike.body.rotation.z, lerp(previousPose.lean, rider.lean, blend), 10, dt)
    bike.body.rotation.x = damp(bike.body.rotation.x, lerp(previousPose.pitch, rider.pitch, blend), 9, dt)
    const wheelAngle = lerp(previousPose.wheelAngle, rider.wheelAngle, blend)
    for (const wheel of bike.wheels) wheel.rotation.x = wheelAngle
    return { frame, distance, lateral, heading }
  }

  private update(dt: number) {
    const { route, riders } = this.world
    const [player, ...opponents] = riders
    this.previousTravelHeading = this.handling.travelHeading
    for (const rider of riders) {
      const { distance, lateral, speed, lean, pitch, heading, wheelAngle } = rider
      Object.assign(rider.previousPose, { distance, lateral, speed, lean, pitch, heading, wheelAngle })
    }
    const previousTime = this.time
    this.time += dt
    const keyboardSteering = +this.input.has('ArrowRight') - +this.input.has('ArrowLeft')
    const controls = {
      steering: keyboardSteering || this.touchSteering,
      gas: this.isPressed('ArrowUp'),
      brake: this.isPressed('ArrowDown'),
    }
    const { progress, impact } = drive(player, this.handling, route, getRouteDistance(player.distance), controls, dt)
    if (impact > 0) this.audio.impact('barrier', impact)
    const finish = route.length * laps
    const advance = (rider: Rider, movement: number) => {
      const remaining = finish - rider.distance
      rider.distance += movement
      if (rider.finish === null && movement > 0 && movement >= remaining) {
        rider.finish = previousTime + dt * remaining / movement
      }
    }
    advance(player, progress)
    for (const [index, rider] of opponents.entries()) {
      const distance = getRouteDistance(rider.distance)
      const frame = route.frame(distance)
      const a = frame.direction
      const b = route.frame(distance + 19).direction
      const turn = a.angleTo(b)
      const base = [65, 61.5, 58][index]
      const targetSpeed = Math.max(37, base - turn * 61 + Math.sin(distance / 49 + index * 2) * 3)
      rider.speed = T.MathUtils.damp(rider.speed, targetSpeed, rider.speed < targetSpeed ? 0.77 : 2.4, dt)
      let lane = [-2.85, 2.6, -0.36][index] + Math.sin(distance / 38 + index * 2) * 1.06
      const gap = routeGap(player.distance - progress, rider.distance, route.length)
      if (Math.abs(gap) < 13 && Math.abs(lane - player.lateral) < 1.35) {
        lane += lane >= player.lateral ? 1.9 : -1.9
      }
      rider.lateral = T.MathUtils.damp(rider.lateral, lane, 2.4, dt)
      advance(rider, rider.speed * dt)
      rider.lean = T.MathUtils.clamp(b.dot(frame.right) * -1.2, -0.49, 0.49)
    }
    for (const rider of opponents) {
      const contact = riderContact(player, this.handling, rider, route.length, this.riderContacts.has(rider))
      if (contact.touching) this.riderContacts.add(rider)
      else this.riderContacts.delete(rider)
      if (contact.impact > 0) this.audio.impact('rider', contact.impact)
    }
    player.lean = this.handling.lean
    player.pitch = this.handling.pitch
    player.heading = this.handling.heading
    for (const rider of riders) {
      rider.wheelAngle -= (rider.previousPose.speed + rider.speed) * 0.5 * dt / 0.63
    }
    if (player.finish !== null) {
      this.phase = 'finished'
      this.time = player.finish
      this.input.clear()
    }
  }

  private render(dt: number) {
    const { route, scene, riders: [player, ...opponents] } = this.world
    const startView = this.phase === 'ready' || this.phase === 'finished'
    // Render between the last two physics states, even on frames without a physics tick.
    const blend = startView ? 1 : this.accumulator / physicsStep
    const { frame, distance, lateral, heading } = this.place(player, blend, dt)
    for (const rider of opponents) this.place(rider, blend, dt)
    const { lerp } = T.MathUtils
    const speedRatio = lerp(player.previousPose.speed, player.speed, blend) / maxSpeed
    const travelHeading = lerp(this.previousTravelHeading, this.handling.travelHeading, blend)
    const cameraHeading = lerp(travelHeading, heading, 0.35) * 0.4
    const offset = frame.direction.clone().multiplyScalar(Math.cos(cameraHeading))
      .addScaledVector(frame.right, Math.sin(cameraHeading))
      .multiplyScalar(-6.35 - speedRatio * 1.85)
    offset.y = 3.3 + speedRatio * 0.6
    const look = route.frame(distance + 18 + 8 * speedRatio, lateral * 0.38).point.sub(frame.point)
    look.y = 2.35
    const smoothing = this.resetCamera ? 1 : 1 - Math.exp(-dt * 13)
    // Smooth the framing relative to the bike so straight-line travel adds no camera lag.
    this.cameraOffset.lerp(offset, smoothing)
    this.cameraLookOffset.lerp(look, smoothing)
    this.camera.position.copy(frame.point).add(this.cameraOffset)
    this.camera.lookAt(look.copy(frame.point).add(this.cameraLookOffset))
    const filmOffset = startView && this.camera.aspect > 1.36 ? -9.2 : 0
    this.camera.filmOffset = this.resetCamera ? filmOffset : T.MathUtils.damp(this.camera.filmOffset, filmOffset, 6, dt)
    const portraitFov = T.MathUtils.lerp(49, 68, T.MathUtils.clamp((1 - this.camera.aspect) / 0.45, 0, 1))
    this.camera.fov = portraitFov + speedRatio * 8
    this.camera.updateProjectionMatrix()
    this.resetCamera = false
    this.renderer.render(scene, this.camera)
  }

  private publish() {
    const { riders, route } = this.world
    const player = riders[0]
    const waitingForLandscape = this.portrait && (this.phase === 'countdown' || this.phase === 'racing')
    const audiblePhase = waitingForLandscape ? 'paused' : this.phase
    const count = audiblePhase === 'countdown' ? String(Math.ceil(this.countdown)) : audiblePhase === 'racing' && this.time < 0.66 ? 'LOS!' : ''
    const braking = this.phase === 'racing' && this.isPressed('ArrowDown')
    const ahead = riders.slice(1).filter(rider => {
      if (player.finish !== null) return rider.finish !== null && rider.finish <= player.finish
      return rider.distance > player.distance
    })
    const lap = Math.min(laps, Math.floor(Math.max(0, player.distance) / route.length) + 1)
    this.audio.update({
      phase: audiblePhase,
      count,
      lap,
      finalLap: lap === laps,
      won: ahead.length === 0,
      speedRatio: player.speed / maxSpeed,
      throttle: !braking && this.isPressed('ArrowUp'),
      braking,
      onCurb: curbGripLoss(player.lateral) > 0.05,
      scraping: this.handling.barrier !== 0,
    })
    this.onState({
      phase: this.phase,
      waitingForLandscape,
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
