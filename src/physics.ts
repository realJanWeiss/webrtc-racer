import { MathUtils } from 'three'
import { maxSpeed } from './game-config.ts'
import { roadHalf } from './route.ts'
import type { Route } from './route.ts'

const { clamp, damp, euclideanModulo, lerp, smoothstep } = MathUtils
export const physicsStep = 1 / 120
const headingLimit = 1.28
const wall = roadHalf + 0.33

type BikeMotion = {
  distance: number
  lateral: number
  speed: number
}

export function createHandling() {
  return {
    heading: 0,
    travelHeading: 0,
    steering: 0,
    lean: 0,
    pitch: 0,
    barrier: 0,
  }
}

type Handling = ReturnType<typeof createHandling>
export type Controls = { steering: number; gas: boolean; brake: boolean }

export const curbGripLoss = (lateral: number) => smoothstep(Math.abs(lateral), roadHalf - 0.45, wall)

export function drive(bike: BikeMotion, handling: Handling, route: Route, roadDistance: number, controls: Controls, dt: number) {
  const curb = curbGripLoss(bike.lateral)
  const previousSpeed = bike.speed
  const speedRatio = previousSpeed / maxSpeed
  const engine = 28 - 21 * speedRatio ** 1.45
  const drag = lerp(2.4, 7, speedRatio ** 2)
  const acceleration = (controls.brake ? -38 : controls.gas ? engine : 0) - drag - 12 * curb
  bike.speed = clamp(previousSpeed + acceleration * dt, 0, maxSpeed)
  const speed = (previousSpeed + bike.speed) * 0.5

  handling.steering = damp(handling.steering, controls.steering, 18, dt)
  const yawRate = handling.steering * lerp(2.65, 1.65, speedRatio) * smoothstep(speed, 0, 9)
  const heading = clamp(handling.heading + yawRate * dt, -headingLimit, headingLimit)
  const lateralGrip = 92 * (1 - 0.47 * curb) * (controls.brake ? 0.78 : 1)
  const gripRate = Math.min(4.8, lateralGrip / Math.max(speed, 1))
  const travelHeading = handling.travelHeading + clamp(heading - handling.travelHeading, -gripRate * dt, gripRate * dt)
  const lateralAcceleration = speed * (travelHeading - handling.travelHeading) / dt
  handling.lean = -clamp(lateralAcceleration / 112, -0.52, 0.52)
  handling.pitch = clamp((bike.speed - previousSpeed) / dt * 0.0025, -0.1, 0.065)
  let impact = 0
  let progress = 0

  if (speed > 0) {
    const frame = route.frame(roadDistance)
    const travel = speed * dt
    const direction = (handling.travelHeading + travelHeading) * 0.5
    progress = Math.cos(direction) * travel
    const position = frame.point.clone().addScaledVector(frame.direction, progress)
      .addScaledVector(frame.right, bike.lateral + Math.sin(direction) * travel)

    // Project onto the road so cornering on the inside covers less ground per lap.
    for (let i = 0; i < 3; i++) {
      const next = route.frame(roadDistance + progress)
      progress = Math.max(0, progress + (position.x - next.point.x) * next.direction.x
        + (position.z - next.point.z) * next.direction.z)
    }
    const next = route.frame(roadDistance + progress)
    const lateral = position.sub(next.point).dot(next.right)
    const roadTurn = Math.atan2(next.direction.dot(frame.right), next.direction.dot(frame.direction))
    handling.travelHeading = clamp(travelHeading - roadTurn, -headingLimit, headingLimit)
    handling.heading = clamp(heading - roadTurn, handling.travelHeading - 0.22, handling.travelHeading + 0.22)
    handling.heading = clamp(handling.heading, -headingLimit, headingLimit)
    bike.lateral = clamp(lateral, -wall, wall)

    if (Math.abs(lateral) >= wall) {
      const side = Math.sign(lateral)
      const tangentSpeed = bike.speed * Math.cos(handling.travelHeading)
      const normalSpeed = Math.max(0, side * bike.speed * Math.sin(handling.travelHeading))
      if (handling.barrier !== side && normalSpeed > 0) {
        impact = normalSpeed / maxSpeed
        const rebound = Math.min(normalSpeed * 0.24, tangentSpeed * 0.55)
        bike.speed = Math.hypot(tangentSpeed * 0.92, rebound)
        handling.travelHeading = -side * Math.atan2(rebound, tangentSpeed * 0.92)
        handling.heading = lerp(handling.heading, handling.travelHeading, 0.78)
      } else if (normalSpeed > 0) {
        bike.speed = Math.max(0, tangentSpeed - 18 * dt)
        handling.travelHeading = 0
        handling.heading = damp(handling.heading, 0, 12, dt)
      }
      handling.barrier = side
    } else if (Math.abs(lateral) < wall - 0.12) {
      handling.barrier = 0
    }
  } else {
    handling.barrier = 0
  }

  return { progress, impact }
}

export function routeGap(from: number, to: number, length: number) {
  return euclideanModulo(to - from + length / 2, length) - length / 2
}

export function riderContact(player: BikeMotion, handling: Handling, opponent: BikeMotion, length: number, inContact: boolean) {
  const gap = routeGap(player.distance, opponent.distance, length)
  const offset = player.lateral - opponent.lateral
  const separation = Math.hypot(gap / 2.7, offset / 1.05)
  if (separation > (inContact ? 1.15 : 1)) return { touching: false, impact: 0 }
  if (inContact) return { touching: true, impact: 0 }

  const closingSpeed = Math.max(0, (player.speed - opponent.speed) * Math.sign(gap))
  const side = Math.sign(offset) || -Math.sign(handling.steering) || 1
  player.speed = Math.max(0, player.speed - closingSpeed * (gap > 0 ? 0.44 : 0.04))
  player.lateral = clamp(player.lateral + side * (1 - separation) * 0.7, -wall, wall)
  const deflection = side * lerp(0.055, 0.24, clamp(closingSpeed / 32, 0, 1))
  handling.travelHeading = clamp(handling.travelHeading + deflection, -headingLimit, headingLimit)
  handling.heading = clamp(handling.heading + deflection * 0.55, -headingLimit, headingLimit)
  return { touching: true, impact: 0.11 + closingSpeed / maxSpeed }
}
