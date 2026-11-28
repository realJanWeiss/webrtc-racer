import assert from 'node:assert/strict'
import { test } from 'node:test'
import { laps, tracksById } from '../src/game-config.ts'
import { createHandling, physicsStep, riderContact } from '../src/physics.ts'
import { createRoute } from '../src/route.ts'
import { racePosition, Simulation } from '../src/simulation.ts'

test('a rider collision across the start line registers once per contact', () => {
  const length = createRoute(tracksById.city).length
  const rider = { distance: length - 0.5, lateral: 0, speed: 50 }
  const opponent = { distance: 0.5, lateral: 0, speed: 25 }
  const handling = createHandling()

  const first = riderContact(rider, handling, opponent, length, false)
  assert.equal(first.touching, true)
  assert.ok(first.impact > 0)
  assert.ok(rider.speed < 50)

  const speed = rider.speed
  assert.deepEqual(riderContact(rider, handling, opponent, length, true), { touching: true, impact: 0 })
  assert.equal(rider.speed, speed)
})

test('riders are ranked by finish time and abandoned riders drop out of the standings', () => {
  const route = createRoute(tracksById.city)
  const simulation = new Simulation(route, [0, 1, 2, 3])
  const [first, second, abandoned] = simulation.riders
  const finishLine = route.length * laps
  Object.assign(first, { distance: finishLine - 0.1, lateral: -3, speed: 35 })
  Object.assign(second, { distance: finishLine - 0.2, lateral: 3, speed: 35 })
  abandoned.distance = finishLine - 0.01
  assert.equal(racePosition(simulation.riders, 0), 2)
  simulation.abandon(2)
  assert.equal(abandoned.active, false)
  assert.equal(racePosition(simulation.riders, 0), 1)

  simulation.step(physicsStep, new Map(), () => {})
  assert.ok(first.finish > 0 && first.finish < second.finish)
  assert.ok(second.finish < physicsStep)
  assert.equal(abandoned.finish, null)
  assert.equal(racePosition(simulation.riders, 0), 1)
  assert.equal(racePosition(simulation.riders, 1), 2)
})
