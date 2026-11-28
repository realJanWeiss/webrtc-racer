import * as T from 'three'
import { createBike } from './bike'
import { RaceAudio } from './race-audio'
import {
  defaultTrackId, isDrivingPhase, laps, maxSpeed, primaryRiderSlot, riderSlots, tracks,
  type RacePhase, type TrackId,
} from './game-config'
import { curbGripLoss, physicsStep, type Controls } from './physics'
import { createWorld } from './tracks'
import { getRouteDistance } from './route'
import type { Route } from './route'
import { gridPoses, idleControls, racePosition, Simulation, type RiderPose } from './simulation'
import { snapshotInterval } from './lan-protocol'
import type { Snapshot } from './lan-protocol'

type Rider = RiderPose & {
  bike: ReturnType<typeof createBike>
  previousPose: RiderPose
}
type World = ReturnType<typeof createWorld> & { riders: Rider[] }

export type RaceState = {
  phase: RacePhase
  waitingForLandscape: boolean
  speed: number
  lap: number
  position: number
  time: number
  count: string
  riders: readonly RiderPose[]
  slot: number
  route: Route
}

export class Race {
  private readonly renderer: T.WebGLRenderer
  private readonly resizeObserver: ResizeObserver
  private readonly keys = new Set<string>()
  private touchControls = idleControls
  private readonly audio = new RaceAudio()
  private readonly camera = new T.PerspectiveCamera(49, 1, 0.12, 1200)
  private readonly worlds = new Map<TrackId, World>()
  private world: World
  private phase: RacePhase = 'ready'
  private resumePhase: 'countdown' | 'racing' = 'racing'
  private portrait = false
  private time = 0
  private countdown = 0
  private previous: number | undefined
  private lastUpdate = 0
  private accumulator = 0
  private simulation!: Simulation
  private readonly localInput = new Map([[primaryRiderSlot, idleControls]])
  private online: { race: number; slot: number; receivedAt: number; sequence: number } | undefined
  private guestFrames: Snapshot[] = []
  private clockOffset = Infinity
  private resetCamera = true
  private readonly cameraOffset = new T.Vector3()
  private readonly cameraLookOffset = new T.Vector3()
  private readonly onState: (state: RaceState) => void

  constructor(canvas: HTMLCanvasElement, onState: (state: RaceState) => void) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
    this.onState = onState
    for (const track of tracks) {
      const world = createWorld(track)
      const riders = gridPoses().map((pose, slot) => {
        const bike = createBike(Number(riderSlots[slot].color.replace('#', '0x')), slot === primaryRiderSlot)
        world.scene.add(bike.node)
        return { ...pose, bike, previousPose: { ...pose } }
      })
      this.worlds.set(track.id, { ...world, riders })
    }
    this.world = this.worlds.get(defaultTrackId)!
    this.select(defaultTrackId)
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(canvas)
  }

  start(portrait: boolean) {
    this.online = undefined
    this.resetGrid()
    this.portrait = portrait
    this.phase = 'countdown'
    this.countdown = 3
    this.publish()
  }

  unlockAudio() {
    this.audio.unlock()
  }

  setKey(key: string, pressed: boolean) {
    if (pressed) this.keys.add(key)
    else this.keys.delete(key)
  }

  setTouchControls(controls: Controls) {
    this.touchControls = controls
  }

  private get gasHeld() {
    return this.keys.has('ArrowUp') || this.touchControls.gas
  }

  private get brakeHeld() {
    return this.keys.has('ArrowDown') || this.touchControls.brake
  }

  controls(): Controls {
    if (this.portrait || !isDrivingPhase(this.phase)) return idleControls
    const keyboardSteering = +this.keys.has('ArrowRight') - +this.keys.has('ArrowLeft')
    return {
      steering: keyboardSteering || this.touchControls.steering,
      gas: this.gasHeld,
      brake: this.brakeHeld,
    }
  }

  applySnapshot(snapshot: Snapshot, slot: number) {
    const isNewRace = this.online?.race !== snapshot.race
    if (this.online && !isNewRace && snapshot.sequence <= this.online.sequence) return
    const receivedAt = performance.now()
    if (isNewRace) {
      this.guestFrames = []
      this.clockOffset = Infinity
      this.world = this.worlds.get(snapshot.track)!
      this.resetGrid()
    }
    const previousBlend = this.onlineBlend(receivedAt)
    this.online = { race: snapshot.race, slot, receivedAt, sequence: snapshot.sequence }
    if (slot !== primaryRiderSlot && Number.isFinite(snapshot.sentAt)) {
      this.clockOffset = Math.min(this.clockOffset, receivedAt - snapshot.sentAt)
      this.guestFrames.push(snapshot)
      if (this.guestFrames.length > 8) this.guestFrames.shift()
    }
    const player = snapshot.riders[slot]
    this.phase = player.finish === null ? snapshot.phase : 'finished'
    this.time = player.finish ?? snapshot.time
    this.countdown = snapshot.countdown
    this.world.riders.forEach((rider, index) => {
      const pose = snapshot.riders[index]
      if (!isNewRace) {
        const previous = rider.previousPose
        for (const key of ['distance', 'lateral', 'speed', 'lean', 'pitch', 'heading', 'travelHeading', 'wheelAngle'] as const) {
          previous[key] = T.MathUtils.lerp(previous[key], rider[key], previousBlend)
        }
      } else Object.assign(rider.previousPose, pose)
      Object.assign(rider, pose)
    })
    for (const impact of snapshot.impacts) {
      if (impact.slot === slot) this.audio.impact(impact.kind, impact.strength)
    }
    this.publish()
  }

  private onlineBlend(now: number) {
    return T.MathUtils.clamp((now - (this.online?.receivedAt ?? now)) / snapshotInterval, 0, 1)
  }

  private renderOnline(now: number, dt: number) {
    const frames = this.guestFrames
    if (!frames.length) {
      this.render(dt, this.onlineBlend(now))
      return
    }
    // Map guest time to the host clock and play two snapshot intervals behind.
    const playAt = now - this.clockOffset - 2 * snapshotInterval
    while (frames.length > 1 && frames[1].sentAt <= playAt) frames.shift()
    const first = frames[0]
    const next = frames[1] ?? first
    const span = next.sentAt - first.sentAt
    const blend = span > 0 ? T.MathUtils.clamp((playAt - first.sentAt) / span, 0, 1) : 1
    this.render(dt, blend, first.riders, next.riders)
  }

  setPortrait(portrait: boolean) {
    this.portrait = portrait
    if (!isDrivingPhase(this.phase)) return
    this.previous = undefined
    this.keys.clear()
    this.publish()
  }

  select(track: TrackId) {
    this.online = undefined
    this.world = this.worlds.get(track)!
    this.phase = 'ready'
    this.keys.clear()
    this.resetGrid()
    this.publish()
  }

  togglePause() {
    if (this.online) return
    if (this.phase === 'paused') {
      this.audio.unlock()
      this.phase = this.resumePhase
    } else if (isDrivingPhase(this.phase)) {
      this.resumePhase = this.phase
      this.phase = 'paused'
    }
    this.previous = undefined
    this.keys.clear()
    this.publish()
  }

  blur() {
    this.keys.clear()
    if (!this.online && isDrivingPhase(this.phase)) this.togglePause()
  }

  thumbnails() {
    const preview = new T.PerspectiveCamera(51, 2.25, 0.1, 1200)
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(450, 200, false)
    const thumbnails: Partial<Record<TrackId, string>> = {}
    for (const [track, world] of this.worlds) {
      const { point, direction, right } = world.route.frame(6)
      preview.position.copy(point).addScaledVector(direction, -6).addScaledVector(right, 5)
      preview.position.y = 7.5
      const target = point.clone().addScaledVector(direction, 28)
      target.y = 3.1
      const visibility = world.riders.map(rider => rider.bike.node.visible)
      world.riders.forEach(rider => { rider.bike.node.visible = false })
      preview.lookAt(target)
      this.renderer.render(world.scene, preview)
      thumbnails[track] = this.renderer.domElement.toDataURL('image/webp', 0.87)
      world.riders.forEach((rider, i) => { rider.bike.node.visible = visibility[i] })
    }
    return thumbnails
  }

  run() {
    this.resize()
    this.renderer.setAnimationLoop((now: number) => {
      const dt = Math.min((now - (this.previous ?? now)) / 1000, 0.1)
      this.previous = now
      if (this.online) {
        this.renderOnline(now, dt)
        return
      }
      const active = !this.portrait && isDrivingPhase(this.phase)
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

  dispose() {
    this.renderer.setAnimationLoop(null)
    this.resizeObserver.disconnect()
    this.audio.dispose()
    this.renderer.dispose()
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
    this.simulation = new Simulation(this.world.route, [primaryRiderSlot])
    this.world.riders.forEach((rider, i) => {
      const pose = this.simulation.riders[i]
      Object.assign(rider, pose)
      Object.assign(rider.previousPose, pose)
      rider.bike.node.visible = true
      rider.bike.body.rotation.set(0, 0, 0)
    })
    this.time = 0
    this.accumulator = 0
    this.previous = undefined
    this.resetCamera = true
  }

  private place(rider: Rider, blend: number, dt: number, previousPose = rider.previousPose, pose: RiderPose = rider) {
    const { bike } = rider
    const { lerp, damp } = T.MathUtils
    const distance = getRouteDistance(lerp(previousPose.distance, pose.distance, blend))
    const lateral = lerp(previousPose.lateral, pose.lateral, blend)
    const frame = this.world.route.frame(distance, lateral)
    const heading = lerp(previousPose.heading, pose.heading, blend)
    bike.node.position.copy(frame.point)
    bike.node.rotation.y = frame.yaw - heading
    bike.body.rotation.z = damp(bike.body.rotation.z, lerp(previousPose.lean, pose.lean, blend), 10, dt)
    bike.body.rotation.x = damp(bike.body.rotation.x, lerp(previousPose.pitch, pose.pitch, blend), 9, dt)
    const wheelAngle = lerp(previousPose.wheelAngle, pose.wheelAngle, blend)
    for (const wheel of bike.wheels) wheel.rotation.x = wheelAngle
  }

  private update(dt: number) {
    const { riders } = this.world
    riders.forEach((rider, i) => Object.assign(rider.previousPose, this.simulation.riders[i]))
    this.localInput.set(primaryRiderSlot, this.controls())
    this.simulation.step(dt, this.localInput, impact => this.audio.impact(impact.kind, impact.strength))
    riders.forEach((rider, i) => Object.assign(rider, this.simulation.riders[i]))
    const player = riders[primaryRiderSlot]
    this.time = player.finish ?? this.simulation.time
    if (player.finish !== null) {
      this.phase = 'finished'
      this.keys.clear()
    }
  }

  private render(dt: number, onlineBlend?: number, previous?: RiderPose[], current?: RiderPose[]) {
    const { scene, riders, updateScenery } = this.world
    updateScenery?.(this.time)
    const slot = this.online?.slot ?? primaryRiderSlot
    const player = riders[slot]
    const startView = this.phase === 'ready' || this.phase === 'finished'
    // Interpolate between the most recent simulation poses.
    const blend = onlineBlend ?? (startView ? 1 : this.accumulator / physicsStep)
    riders.forEach((rider, i) => {
      const pose = current?.[i] ?? rider
      rider.bike.node.visible = pose.active
      if (pose.active) this.place(rider, blend, dt, previous?.[i], pose)
    })
    const { lerp } = T.MathUtils
    const speedRatio = lerp(previous?.[slot].speed ?? player.previousPose.speed, current?.[slot].speed ?? player.speed, blend) / maxSpeed
    const bike = player.bike.node
    const forward = new T.Vector3(0, 0, -1).applyEuler(bike.rotation)
    const offset = forward.clone().multiplyScalar(-6.35 - speedRatio * 1.85)
    offset.y = 3.3 + speedRatio * 0.6
    const look = forward.multiplyScalar(18 + 8 * speedRatio)
    look.y = 2.35
    const smoothing = this.resetCamera ? 1 : 1 - Math.exp(-dt * 13)
    // Smooth the framing relative to the bike so straight-line travel adds no camera lag.
    this.cameraOffset.lerp(offset, smoothing)
    this.cameraLookOffset.lerp(look, smoothing)
    this.camera.position.copy(bike.position).add(this.cameraOffset)
    this.camera.lookAt(look.copy(bike.position).add(this.cameraLookOffset))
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
    const slot = this.online?.slot ?? primaryRiderSlot
    const player = riders[slot]
    const waitingForLandscape = this.portrait && isDrivingPhase(this.phase)
    const audiblePhase = waitingForLandscape ? 'paused' : this.phase
    const count = audiblePhase === 'countdown' ? String(Math.ceil(this.countdown)) : audiblePhase === 'racing' && this.time < 0.66 ? 'LOS!' : ''
    const braking = this.phase === 'racing' && this.brakeHeld
    const position = racePosition(riders, slot)
    const lap = Math.min(laps, Math.floor(Math.max(0, player.distance) / route.length) + 1)
    this.audio.update({
      phase: audiblePhase,
      count,
      lap,
      finalLap: lap === laps,
      won: position === 1,
      speedRatio: player.speed / maxSpeed,
      throttle: !braking && this.gasHeld,
      braking,
      onCurb: curbGripLoss(player.lateral) > 0.05,
      scraping: player.scraping,
    })
    this.onState({
      phase: this.phase,
      waitingForLandscape,
      speed: Math.round(player.speed * 3.6),
      lap,
      position,
      time: this.time,
      count,
      riders,
      slot,
      route,
    })
  }
}
