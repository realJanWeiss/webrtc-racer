import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LanHost } from '../src/lan-host.ts'
import { Simulation } from '../src/simulation.ts'

test('only the host can start a LAN race and a rematch resets the grid', t => {
  let now = 0
  t.mock.timers.enable({ apis: ['setInterval'] })
  t.mock.method(performance, 'now', () => now)
  globalThis.window = { setInterval }
  const host = new LanHost()
  t.after(() => {
    host.close()
    delete globalThis.window
  })

  let snapshot
  const hostSlot = host.add(message => {
    if (message.type === 'snapshot') snapshot = structuredClone(message)
  })
  host.receive(hostSlot, { type: 'start', track: 0 })
  assert.equal(snapshot, undefined)
  const guestSlot = host.add(() => {})
  host.receive(guestSlot, { type: 'start', track: 0 })
  assert.equal(snapshot, undefined)

  host.receive(hostSlot, { type: 'start', track: 0 })
  assert.equal(snapshot.phase, 'countdown')
  const firstRace = snapshot.race

  // Finish on the first driving step so this test only depends on the host's race lifecycle.
  t.mock.method(Simulation.prototype, 'step', function (dt) {
    this.time += dt
    this.riders[hostSlot].finish = this.time
    this.riders[guestSlot].finish = this.time
  })
  for (let step = 0; step < 32 && snapshot.phase !== 'finished'; step++) {
    now += 100
    t.mock.timers.tick(100)
  }
  assert.equal(snapshot.phase, 'finished')
  assert.ok(snapshot.riders[hostSlot].finish > 0)
  assert.ok(snapshot.riders[guestSlot].finish > 0)

  host.receive(hostSlot, { type: 'start', track: 1 })
  assert.equal(snapshot.race, firstRace + 1)
  assert.equal(snapshot.sequence, 0)
  assert.equal(snapshot.phase, 'countdown')
  assert.equal(snapshot.track, 1)
  assert.ok(snapshot.riders.every(rider => rider.active && rider.finish === null && rider.speed === 0))
})
