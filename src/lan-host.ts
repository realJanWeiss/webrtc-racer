import { minimumPlayers, snapshotInterval } from './lan-protocol.ts'
import type { ClientMessage, Lobby, ServerMessage, Snapshot } from './lan-protocol.ts'
import { physicsStep } from './physics.ts'
import type { Controls } from './physics.ts'
import { createRoute } from './route.ts'
import { defaultTrackId, isDrivingPhase, isTrackId, primaryRiderSlot, riderSlots, tracksById } from './game-config.ts'
import { Simulation } from './simulation.ts'
import type { Impact } from './simulation.ts'

type Rider = { send: (message: ServerMessage) => void; inputAt: number }

export class LanHost {
  private players = new Map<number, Rider>()
  private inputs = new Map<number, Controls>()
  private phase: Lobby['phase'] = 'ready'
  private simulation?: Simulation
  private track = defaultTrackId
  private race = 0
  private sequence = 0
  private countdown = 0
  private impacts: Impact[] = []
  private accumulator = 0
  private previous = 0
  private snapshotAt = 0
  private timer?: number

  add(send: Rider['send']) {
    const slot = riderSlots.findIndex((_, index) => !this.players.has(index))
    if (slot < 0 || isDrivingPhase(this.phase)) throw new Error('Das Rennen läuft oder die Lobby ist voll.')
    this.players.set(slot, { send, inputAt: 0 })
    this.lobby()
    return slot
  }

  remove(slot: number) {
    this.players.delete(slot)
    this.inputs.delete(slot)
    if (isDrivingPhase(this.phase)) this.simulation?.abandon(slot)
    this.finishIfDone()
    this.lobby()
  }

  receive(slot: number, message: ClientMessage) {
    const player = this.players.get(slot)
    if (!player) return
    if (message?.type === 'start') {
      if (slot !== primaryRiderSlot || this.players.size < minimumPlayers || isDrivingPhase(this.phase)) return
      if (!isTrackId(message.track)) return
      this.track = message.track
      this.race++
      this.sequence = 0
      this.simulation = new Simulation(createRoute(tracksById[this.track]), [...this.players.keys()])
      this.inputs.clear()
      this.impacts = []
      this.countdown = 3
      this.phase = 'countdown'
      this.accumulator = 0
      this.previous = this.snapshotAt = performance.now()
      this.lobby()
      this.snapshot()
      this.timer = window.setInterval(() => this.tick(), physicsStep * 1000)
    } else if (message?.type === 'input' && isDrivingPhase(this.phase)) {
      const { steering, gas, brake } = message.controls ?? {}
      if (!Number.isFinite(steering) || typeof gas !== 'boolean' || typeof brake !== 'boolean') return
      this.inputs.set(slot, { steering: Math.max(-1, Math.min(1, steering)), gas, brake })
      player.inputAt = performance.now()
    }
  }

  close() {
    clearInterval(this.timer)
    this.players.clear()
  }

  private lobby() {
    const players = [...this.players.keys()]
    for (const [slot, player] of this.players) {
      player.send({ type: 'lobby', slot, host: primaryRiderSlot, players, phase: this.phase })
    }
  }

  private snapshot() {
    const simulation = this.simulation
    if (!simulation || this.phase === 'ready') return
    const snapshot: Snapshot = {
      type: 'snapshot', phase: this.phase, track: this.track, race: this.race, time: simulation.time,
      sequence: this.sequence++, sentAt: performance.now(),
      countdown: this.countdown, riders: simulation.riders, impacts: this.impacts,
    }
    this.impacts = []
    for (const player of this.players.values()) player.send(snapshot)
  }

  private finishIfDone() {
    if (this.phase !== 'racing' || ![...this.players.keys()].every(slot => this.simulation!.riders[slot].finish !== null)) return
    this.phase = 'finished'
    clearInterval(this.timer)
    this.snapshot()
    this.lobby()
  }

  private tick() {
    const now = performance.now()
    this.accumulator += Math.min((now - this.previous) / 1000, 0.1)
    this.previous = now
    for (const [slot, player] of this.players) {
      if (now - player.inputAt > 500) this.inputs.delete(slot)
    }
    while (this.accumulator >= physicsStep) {
      this.accumulator -= physicsStep
      if (this.phase === 'countdown') {
        this.countdown = Math.max(0, this.countdown - physicsStep)
        if (this.countdown <= 1e-9) {
          this.phase = 'racing'
          this.lobby()
        }
      } else {
        this.simulation!.step(physicsStep, this.inputs, event => this.impacts.push(event))
      }
    }
    this.finishIfDone()
    if (isDrivingPhase(this.phase) && now - this.snapshotAt >= snapshotInterval) {
      this.snapshotAt = now - (now - this.snapshotAt) % snapshotInterval
      this.snapshot()
    }
  }
}
