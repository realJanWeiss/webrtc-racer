import { countdownSeconds } from './game-config.ts'
import { physicsStep, type Controls } from './physics.ts'
import type { Route } from './route.ts'
import { Simulation, type Impact } from './simulation.ts'

export class RaceRun {
  private readonly simulation: Simulation
  private readonly participants: Set<number>
  private countdownSteps = Math.ceil(countdownSeconds / physicsStep)
  private accumulator = 0
  private finished = false

  constructor(route: Route, humanSlots: readonly number[]) {
    this.simulation = new Simulation(route, humanSlots)
    this.participants = new Set(humanSlots)
  }

  get phase() {
    return this.finished ? 'finished' : this.countdownSteps > 0 ? 'countdown' : 'racing'
  }

  get countdown() {
    return this.countdownSteps * physicsStep
  }

  get time() {
    return this.simulation.time
  }

  get riders() {
    return this.simulation.riders
  }

  get blend() {
    return this.accumulator / physicsStep
  }

  advance(elapsed: number, inputs: ReadonlyMap<number, Controls>, reportImpact: (impact: Impact) => void, beforeStep?: () => void) {
    if (this.finished) return
    this.accumulator += elapsed
    while (this.accumulator >= physicsStep && !this.finished) {
      this.accumulator -= physicsStep
      if (this.countdownSteps > 0) {
        this.countdownSteps--
      } else {
        beforeStep?.()
        this.simulation.step(physicsStep, inputs, reportImpact)
      }
      this.finishIfDone()
    }
  }

  abandon(slot: number) {
    if (this.finished || !this.participants.delete(slot)) return
    this.simulation.abandon(slot)
    this.finishIfDone()
  }

  private finishIfDone() {
    if (this.countdownSteps > 0) return
    for (const slot of this.participants) {
      if (this.riders[slot].finish === null) return
    }
    this.finished = true
  }
}
