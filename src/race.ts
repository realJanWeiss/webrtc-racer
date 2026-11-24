import * as T from 'three'
import { createBike } from './bike'
import { RaceAudio } from './race-audio'
import { curbGripLoss, maxSpeed, physicsStep } from './physics'
import { createWorld } from './tracks'
import { tracks } from './route'
import type { Route } from './route'
import { colors, getRouteDistance, gridPoses, idleControls, laps, racePosition, Simulation } from './simulation'
import type { RiderPose } from './simulation'
import { snapshotInterval } from './lan-protocol'
import type { Snapshot } from './lan-protocol'

type Phase = 'ready' | 'countdown' | 'racing' | 'paused' | 'finished'
type Rider = RiderPose & {
  bike: ReturnType<typeof createBike>
  previousPose: RiderPose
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
  slot: number
  route: Route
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
  private simulation!: Simulation
  private readonly localInput = new Map([[0, idleControls]])
  private online: { race: number; slot: number; receivedAt: number } | undefined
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
      const riders = gridPoses().map((pose, i) => {
        const bike = createBike(Number(colors[i].replace('#', '0x')), i === 0)
        world.scene.add(bike.node)
        return { ...pose, bike, previousPose: { ...pose } }
      })
      return { ...world, riders }
    })
    this.world = this.worlds[0]
    this.select(0)
    new ResizeObserver(() => this.resize()).observe(canvas)
  }

  start(portrait: boolean) {
    this.audio.unlock()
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

  controls() {
    if (this.portrait || (this.phase !== 'countdown' && this.phase !== 'racing')) return idleControls
    const keyboardSteering = +this.input.has('ArrowRight') - +this.input.has('ArrowLeft')
    return {
      steering: keyboardSteering || this.touchSteering,
      gas: this.isPressed('ArrowUp'),
      brake: this.isPressed('ArrowDown'),
    }
  }

  applySnapshot(snapshot: Snapshot, slot: number) {
    const isNewRace = this.online?.race !== snapshot.race
    const receivedAt = performance.now()
    if (isNewRace) {
      this.world = this.worlds[snapshot.track]
      this.resetGrid()
    }
    const previousBlend = this.onlineBlend(receivedAt)
    this.online = { race: snapshot.race, slot, receivedAt }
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

  setPortrait(portrait: boolean) {
    this.portrait = portrait
    if (this.phase !== 'countdown' && this.phase !== 'racing') return
    this.previous = undefined
    this.input.clear()
    this.publish()
  }

  select(index: number) {
    this.online = undefined
    this.world = this.worlds[index]
    this.phase = 'ready'
    this.input.clear()
    this.resetGrid()
    this.publish()
  }

  togglePause() {
    if (this.online) return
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
    if (this.online) {
      this.touchInput.clear()
      this.touchSteering = 0
    } else if (this.phase === 'racing' || this.phase === 'countdown') this.togglePause()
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
      if (this.online) {
        this.render(dt, this.onlineBlend(now))
        return
      }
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
    this.simulation = new Simulation(this.world.route, [0])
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
    const { riders } = this.world
    this.localInput.set(0, this.controls())
    this.simulation.step(dt, this.localInput, impact => this.audio.impact(impact.kind, impact.strength))
    for (const [i, rider] of riders.entries()) {
      const { bike: _bike, previousPose, ...pose } = rider
      Object.assign(previousPose, pose)
      Object.assign(rider, this.simulation.riders[i])
    }
    const player = riders[0]
    this.time = player.finish ?? this.simulation.time
    if (player.finish !== null) {
      this.phase = 'finished'
      this.input.clear()
    }
  }

  private render(dt: number, onlineBlend?: number) {
    const { route, scene, riders, updateScenery } = this.world
    updateScenery?.(this.time)
    const slot = this.online?.slot ?? 0
    const player = riders[slot]
    const startView = this.phase === 'ready' || this.phase === 'finished'
    // Interpolate between the most recent simulation poses.
    const blend = onlineBlend ?? (startView ? 1 : this.accumulator / physicsStep)
    const { frame, distance, lateral, heading } = this.place(player, blend, dt)
    for (const rider of riders) {
      rider.bike.node.visible = rider.active
      if (rider !== player && rider.active) this.place(rider, blend, dt)
    }
    const { lerp } = T.MathUtils
    const speedRatio = lerp(player.previousPose.speed, player.speed, blend) / maxSpeed
    const travelHeading = lerp(player.previousPose.travelHeading, player.travelHeading, blend)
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
    const slot = this.online?.slot ?? 0
    const player = riders[slot]
    const waitingForLandscape = this.portrait && (this.phase === 'countdown' || this.phase === 'racing')
    const audiblePhase = waitingForLandscape ? 'paused' : this.phase
    const count = audiblePhase === 'countdown' ? String(Math.ceil(this.countdown)) : audiblePhase === 'racing' && this.time < 0.66 ? 'LOS!' : ''
    const braking = this.phase === 'racing' && this.isPressed('ArrowDown')
    const position = racePosition(riders, slot)
    const lap = Math.min(laps, Math.floor(Math.max(0, player.distance) / route.length) + 1)
    this.audio.update({
      phase: audiblePhase,
      count,
      lap,
      finalLap: lap === laps,
      won: position === 1,
      speedRatio: player.speed / maxSpeed,
      throttle: !braking && this.isPressed('ArrowUp'),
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
