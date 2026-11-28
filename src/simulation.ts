import { MathUtils } from 'three'
import { createHandling, drive, riderContact, routeGap } from './physics.ts'
import type { Controls } from './physics.ts'
import { getRouteDistance, type Route } from './route.ts'

export type RacePhase = 'ready' | 'countdown' | 'racing' | 'paused' | 'finished'

export function isDrivingPhase(phase: RacePhase) {
  return phase === 'countdown' || phase === 'racing'
}

export const laps = 3
export const colors = ['#67d8ff', '#ff547f', '#ffd264', '#ad8bff']
const grid = [[-9.6, 1.35], [-3, -2.45], [-6.9, 3.25], [-12, -1.9]]
const botSpeeds = [65, 61.5, 58]
const botLanes = [-2.85, 2.6, -0.36]
export const idleControls: Controls = { steering: 0, gas: false, brake: false }

export type RiderPose = {
  distance: number
  lateral: number
  speed: number
  lean: number
  pitch: number
  heading: number
  travelHeading: number
  wheelAngle: number
  scraping: boolean
  finish: number | null
  active: boolean
}

export type Impact = { slot: number; kind: 'barrier' | 'rider'; strength: number }

type ReportImpact = (event: Impact) => void
type Step = {
  dt: number
  startTime: number
  previous: Pick<RiderPose, 'speed' | 'distance' | 'finish'>[]
}

export function gridPoses(): RiderPose[] {
  return grid.map(([distance, lateral]) => ({
    distance, lateral, speed: 0, lean: 0, pitch: 0, heading: 0, travelHeading: 0,
    wheelAngle: 0, scraping: false, finish: null, active: true,
  }))
}

export function racePosition(riders: readonly RiderPose[], slot: number) {
  const player = riders[slot]
  return 1 + riders.filter((rider, index) => {
    if (!rider.active || index === slot) return false
    if (player.finish !== null) {
      return rider.finish !== null && (rider.finish < player.finish || (rider.finish === player.finish && index < slot))
    }
    return rider.finish !== null || rider.distance > player.distance
  }).length
}

export class Simulation {
  readonly riders = gridPoses()
  time = 0
  private readonly handling = grid.map(() => createHandling())
  private readonly contacts = new Set<number>()
  private readonly humans: Set<number>
  private readonly route: Route
  private readonly finishDistance: number

  constructor(route: Route, humanSlots: readonly number[]) {
    this.route = route
    this.finishDistance = route.length * laps
    this.humans = new Set(humanSlots)
  }

  abandon(slot: number) {
    const rider = this.riders[slot]
    if (rider.finish === null) rider.active = false
  }

  step(dt: number, inputs: ReadonlyMap<number, Controls>, reportImpact: ReportImpact) {
    const step: Step = {
      dt,
      startTime: this.time,
      previous: this.riders.map(({ speed, distance, finish }) => ({ speed, distance, finish })),
    }
    this.time += dt
    this.moveHumans(step, inputs, reportImpact)
    this.moveBots(step)
    this.resolveContacts(step, reportImpact)
    this.updatePoses(step)
  }

  private advance(rider: RiderPose, movement: number, { startTime, dt }: Step) {
    const remaining = this.finishDistance - rider.distance
    rider.distance += movement
    if (rider.finish === null && movement > 0 && movement >= remaining) {
      rider.finish = startTime + dt * remaining / movement
    }
  }

  private moveHumans(step: Step, inputs: ReadonlyMap<number, Controls>, reportImpact: ReportImpact) {
    const { route, riders } = this
    for (const slot of this.humans) {
      const rider = riders[slot]
      if (!rider.active || rider.finish !== null) continue
      const distance = getRouteDistance(rider.distance)
      const controls = inputs.get(slot) ?? idleControls
      const { progress, impact: strength } = drive(rider, this.handling[slot], route, distance, controls, step.dt)
      this.advance(rider, progress, step)
      if (strength > 0) reportImpact({ slot, kind: 'barrier', strength })
    }
  }

  private moveBots(step: Step) {
    const { route, riders } = this
    const { dt, previous } = step
    let botIndex = 0
    for (const [slot, rider] of riders.entries()) {
      if (this.humans.has(slot)) continue
      const index = botIndex++
      const distance = getRouteDistance(rider.distance)
      const frame = route.frame(distance)
      const ahead = route.frame(distance + 19).direction
      const turn = frame.direction.angleTo(ahead)
      const targetSpeed = Math.max(37, botSpeeds[index] - turn * 61 + Math.sin(distance / 49 + index * 2) * 3)
      rider.speed = MathUtils.damp(rider.speed, targetSpeed, rider.speed < targetSpeed ? 0.77 : 2.4, dt)
      let lane = botLanes[index] + Math.sin(distance / 38 + index * 2) * 1.06
      for (const humanSlot of this.humans) {
        const human = riders[humanSlot]
        if (!human.active || previous[humanSlot].finish !== null) continue
        const gap = routeGap(previous[humanSlot].distance, rider.distance, route.length)
        if (Math.abs(gap) < 13 && Math.abs(lane - human.lateral) < 1.35) {
          lane += lane >= human.lateral ? 1.9 : -1.9
          break
        }
      }
      rider.lateral = MathUtils.damp(rider.lateral, lane, 2.4, dt)
      this.advance(rider, rider.speed * dt, step)
      rider.lean = MathUtils.clamp(ahead.dot(frame.right) * -1.2, -0.49, 0.49)
    }
  }

  private resolveContacts({ previous }: Step, reportImpact: ReportImpact) {
    const { route, riders } = this
    for (const slot of this.humans) {
      const rider = riders[slot]
      const handling = this.handling[slot]
      if (!rider.active || previous[slot].finish !== null) continue
      for (const [otherSlot, other] of riders.entries()) {
        if (otherSlot === slot || !other.active) continue
        const otherIsHuman = this.humans.has(otherSlot)
        if (otherIsHuman && (otherSlot < slot || previous[otherSlot].finish !== null)) continue
        const key = Math.min(slot, otherSlot) * grid.length + Math.max(slot, otherSlot)
        const inContact = this.contacts.has(key)
        const before = { speed: rider.speed, distance: rider.distance, lateral: rider.lateral }
        const contact = riderContact(rider, handling, other, route.length, inContact)
        if (contact.touching) this.contacts.add(key)
        else this.contacts.delete(key)
        if (contact.impact > 0) {
          reportImpact({ slot, kind: 'rider', strength: contact.impact })
          if (otherIsHuman) {
            const response = riderContact(other, this.handling[otherSlot], before, route.length, false)
            reportImpact({ slot: otherSlot, kind: 'rider', strength: response.impact })
          }
        }
      }
    }
  }

  private updatePoses({ dt, previous }: Step) {
    for (const [slot, rider] of this.riders.entries()) {
      const human = this.humans.has(slot)
      if (!rider.active || (human && previous[slot].finish !== null)) continue
      if (human) {
        const { lean, pitch, heading, travelHeading, barrier } = this.handling[slot]
        Object.assign(rider, { lean, pitch, heading, travelHeading, scraping: barrier !== 0 })
      }
      rider.wheelAngle -= (previous[slot].speed + rider.speed) * 0.5 * dt / 0.63
    }
  }
}
