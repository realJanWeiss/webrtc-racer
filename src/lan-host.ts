import { minimumPlayers, snapshotInterval, type ClientMessage, type Lobby, type ServerMessage, type Snapshot } from './lan-protocol.ts'
import { physicsStep, type Controls } from './physics.ts'
import { createRoute } from './route.ts'
import { defaultTrackId, isDrivingPhase, isTrackId, primaryRiderSlot, riderSlots, tracksById } from './game-config.ts'
import { RaceRun } from './race-run.ts'
import type { Impact } from './simulation.ts'

type Rider = { send: (message: ServerMessage) => void; inputAt: number }

export class LanHost {
  private players = new Map<number, Rider>()
  private inputs = new Map<number, Controls>()
  private run?: RaceRun
  private track = defaultTrackId
  private race = 0
  private sequence = 0
  private impacts: Impact[] = []
  private previous = 0
  private snapshotAt = 0
  private timer?: number

  private get phase(): Lobby['phase'] {
    return this.run?.phase ?? 'ready'
  }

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
    const previousPhase = this.phase
    this.run?.abandon(slot)
    if (previousPhase !== 'finished' && this.phase === 'finished') this.finishRace()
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
      this.run = new RaceRun(createRoute(tracksById[this.track]), [...this.players.keys()])
      this.inputs.clear()
      this.impacts = []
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

  private lobby(phase = this.phase) {
    const players = [...this.players.keys()]
    for (const [slot, player] of this.players) {
      player.send({ type: 'lobby', slot, host: primaryRiderSlot, players, phase })
    }
  }

  private snapshot() {
    const run = this.run
    if (!run) return
    const snapshot: Snapshot = {
      type: 'snapshot', phase: run.phase, track: this.track, race: this.race, time: run.time,
      sequence: this.sequence++, sentAt: performance.now(),
      countdown: run.countdown, riders: run.riders, impacts: this.impacts,
    }
    this.impacts = []
    for (const player of this.players.values()) player.send(snapshot)
  }

  private finishRace() {
    clearInterval(this.timer)
    this.snapshot()
  }

  private tick() {
    const run = this.run
    if (!run) return
    const previousPhase = run.phase
    if (previousPhase === 'finished') return
    const now = performance.now()
    const elapsed = Math.min((now - this.previous) / 1000, 0.1)
    this.previous = now
    for (const [slot, player] of this.players) {
      if (now - player.inputAt > 500) this.inputs.delete(slot)
    }
    run.advance(elapsed, this.inputs, event => this.impacts.push(event))
    const phase = run.phase
    if (previousPhase === 'countdown' && phase !== 'countdown') this.lobby('racing')
    if (phase === 'finished') {
      this.finishRace()
      this.lobby()
      return
    }
    if (now - this.snapshotAt >= snapshotInterval) {
      this.snapshotAt = now - (now - this.snapshotAt) % snapshotInterval
      this.snapshot()
    }
  }
}
