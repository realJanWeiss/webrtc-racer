import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wheelRoll, wheelSteering } from '../src/wheel-steering.ts'

const radians = Math.PI / 180

function sample(degrees) {
  const roll = degrees * radians
  const beta = Math.asin(0.8 * Math.cos(roll))
  const gamma = Math.asin(0.8 * Math.sin(roll) / Math.cos(beta))
  return wheelRoll(beta / radians, gamma / radians)
}

test('phone tilt steers in either grip and crosses the angle wrap correctly', () => {
  for (const center of [0, 90, -90, 175]) {
    assert.equal(wheelSteering(sample(center + 2), sample(center)), 0)
    assert.ok(wheelSteering(sample(center + 16), sample(center)) > 0.35)
    assert.ok(wheelSteering(sample(center - 16), sample(center)) < -0.35)
    assert.equal(wheelSteering(sample(center + 40), sample(center)), 1)
  }
})

test('missing and nearly flat orientation samples cannot steer', () => {
  assert.equal(wheelRoll(null, 10), undefined)
  assert.equal(wheelRoll(1, -2), undefined)
})
