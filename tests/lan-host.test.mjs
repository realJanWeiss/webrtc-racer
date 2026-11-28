import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LanHost } from '../src/lan-host.ts'
import { decodeLanMessage, encodeLanMessage } from '../src/lan-protocol.ts'
import { Simulation } from '../src/simulation.ts'
import { riderSlots } from '../src/game-config.ts'

function createHost(t) {
  let now = 0
  t.mock.timers.enable({ apis: ['setInterval'] })
  t.mock.method(performance, 'now', () => now)
  globalThis.window = { setInterval }
  const host = new LanHost()
  t.after(() => {
    host.close()
    delete globalThis.window
  })
  return {
    host,
    advance(ms) {
      now += ms
      t.mock.timers.tick(ms)
    },
  }
}

test('only the host can start a LAN race and a rematch resets the grid', t => {
  const { host, advance } = createHost(t)
  let snapshot
  const hostSlot = host.add(message => {
    if (message.type === 'snapshot') snapshot = structuredClone(message)
  })
  host.receive(hostSlot, { type: 'start', track: 'city' })
  assert.equal(snapshot, undefined)
  const guestSlot = host.add(() => {})
  host.receive(guestSlot, { type: 'start', track: 'city' })
  assert.equal(snapshot, undefined)

  host.receive(hostSlot, decodeLanMessage('{"type":"start","track":0}'))
  assert.equal(snapshot.phase, 'countdown')
  assert.equal(snapshot.track, 'city')
  const firstRace = snapshot.race

  // Finish on the first driving step so this test only depends on the host's race lifecycle.
  t.mock.method(Simulation.prototype, 'step', function (dt) {
    this.time += dt
    this.riders[hostSlot].finish = this.time
    this.riders[guestSlot].finish = this.time
  })
  for (let step = 0; step < 32 && snapshot.phase !== 'finished'; step++) {
    advance(100)
  }
  assert.equal(snapshot.phase, 'finished')
  assert.ok(snapshot.riders[hostSlot].finish > 0)
  assert.ok(snapshot.riders[guestSlot].finish > 0)

  host.receive(hostSlot, { type: 'start', track: 'circuit' })
  assert.equal(snapshot.race, firstRace + 1)
  assert.equal(snapshot.sequence, 0)
  assert.equal(snapshot.phase, 'countdown')
  assert.equal(snapshot.track, 'circuit')
  assert.ok(snapshot.riders.every(rider => rider.active && rider.finish === null && rider.speed === 0))
  const encoded = encodeLanMessage(snapshot)
  assert.equal(JSON.parse(encoded).track, 1)
  assert.deepEqual(decodeLanMessage(encoded), snapshot)
})

test('LAN track messages preserve the existing numeric wire values', () => {
  for (const [track, wireTrack] of [['city', 0], ['circuit', 1]]) {
    const message = { type: 'start', track }
    const encoded = encodeLanMessage(message)
    assert.deepEqual(JSON.parse(encoded), { type: 'start', track: wireTrack })
    assert.deepEqual(decodeLanMessage(encoded), message)
  }
  for (const track of [-1, 2, 0.5, '0', null]) {
    for (const type of ['start', 'snapshot']) {
      assert.equal(decodeLanMessage(JSON.stringify({ type, track })), undefined)
    }
  }
})

test('a disconnect that ends the LAN race publishes one finished lobby', t => {
  const { host, advance } = createHost(t)
  const finishedMessages = []
  const hostSlot = host.add(message => {
    if (message.phase === 'finished') finishedMessages.push(message.type)
  })
  const guestSlot = host.add(() => {})
  host.receive(hostSlot, { type: 'start', track: 'city' })
  t.mock.method(Simulation.prototype, 'step', function (dt) {
    this.time += dt
    this.riders[hostSlot].finish = this.time
  })
  for (let step = 0; step < 32; step++) {
    advance(100)
  }

  assert.deepEqual(finishedMessages, [])
  host.remove(guestSlot)
  assert.deepEqual(finishedMessages, ['snapshot', 'lobby'])
})

test('LAN capacity and the starting grid use the configured rider slots', t => {
  const { host } = createHost(t)
  let snapshot
  const send = message => {
    if (message.type === 'snapshot') snapshot = message
  }
  for (const slot of riderSlots.keys()) {
    assert.equal(host.add(send), slot)
  }
  assert.throws(() => host.add(send), /Lobby ist voll/)
  host.remove(2)
  assert.equal(host.add(send), 2)

  host.receive(0, { type: 'start', track: 'city' })
  assert.equal(snapshot.riders.length, riderSlots.length)
  for (const [slot, { distance, lateral }] of riderSlots.entries()) {
    assert.equal(snapshot.riders[slot].distance, distance)
    assert.equal(snapshot.riders[slot].lateral, lateral)
  }
})
