import type { Controls } from './physics.ts'
import type { Impact, RiderPose } from './simulation.ts'

export const snapshotInterval = 50
export const minimumPlayers = 2

export type ClientMessage =
  | { type: 'start'; track: number }
  | { type: 'input'; controls: Controls }

export type Lobby = {
  type: 'lobby'
  slot: number
  host: number
  players: number[]
  phase: 'ready' | 'countdown' | 'racing' | 'finished'
}

export type Snapshot = {
  type: 'snapshot'
  phase: Exclude<Lobby['phase'], 'ready'>
  track: number
  race: number
  time: number
  countdown: number
  riders: RiderPose[]
  impacts: Impact[]
}

export type ServerMessage = Lobby | Snapshot | { type: 'error'; message: string }
