import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countdownSeconds, laps, tracksById } from '../src/game-config.ts'
import { physicsStep } from '../src/physics.ts'
import { RaceRun } from '../src/race-run.ts'
import { createRoute } from '../src/route.ts'

test('the race runner carries fractional time into driving and stops at the finishing step', () => {
  const route = createRoute(tracksById.city)
  const run = new RaceRun(route, [0])
  const inputs = new Map()
  const reportImpact = () => {}
  const countdownSteps = Math.ceil(countdownSeconds / physicsStep)
  for (let step = 1; step < countdownSteps; step++) {
    run.advance(physicsStep, inputs, reportImpact)
  }
  run.advance(physicsStep / 2, inputs, reportImpact)
  assert.equal(run.phase, 'countdown')
  assert.equal(run.countdown, physicsStep)
  assert.equal(run.time, 0)

  run.advance(physicsStep, inputs, reportImpact)
  assert.equal(run.phase, 'racing')
  assert.equal(run.countdown, 0)
  assert.equal(run.time, 0)
  assert.ok(Math.abs(run.blend - 0.5) < 1e-9)

  const rider = run.riders[0]
  Object.assign(rider, { distance: route.length * laps - 0.1, speed: 35 })
  run.advance(4 * physicsStep, inputs, reportImpact)
  assert.equal(run.phase, 'finished')
  assert.ok(rider.finish > 0 && rider.finish < physicsStep)
  assert.equal(run.time, physicsStep)
  run.advance(physicsStep, inputs, reportImpact)
  assert.equal(run.time, physicsStep)
})
