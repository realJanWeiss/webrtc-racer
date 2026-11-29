import type { Controls } from './physics.ts'
import { tracks, type RacePhase, type TrackId } from './game-config.ts'
import type { Impact, RiderPose } from './simulation.ts'

export const snapshotInterval = 50
export const minimumPlayers = 2
// Invite fragments travel between players and are never sent to the static host.
export const invitePrefix = '#einladung='
export const wheelInvitePrefix = '#lenkrad='

export function validateControls(controls: unknown): Controls | undefined {
  if (!controls || typeof controls !== 'object') return
  const { steering, gas, brake } = controls as Partial<Controls>
  if (typeof steering !== 'number' || !Number.isFinite(steering) ||
    typeof gas !== 'boolean' || typeof brake !== 'boolean') return
  return { steering: Math.max(-1, Math.min(1, steering)), gas, brake }
}

export type ClientMessage =
  | { type: 'start'; track: TrackId }
  | { type: 'input'; controls: Controls }

export type WheelMessage =
  | { type: 'wheel-pause'; paused: boolean }
  | { type: 'wheel-phase'; phase: RacePhase }
  | { type: 'wheel-sensors' }

export type Lobby = {
  type: 'lobby'
  slot: number
  host: number
  players: number[]
  phase: Exclude<RacePhase, 'paused'>
}

export type Snapshot = {
  type: 'snapshot'
  phase: Exclude<Lobby['phase'], 'ready'>
  track: TrackId
  sequence: number
  sentAt: number
  race: number
  time: number
  countdown: number
  riders: RiderPose[]
  impacts: Impact[]
}

export type ServerMessage = Lobby | Snapshot

type LanMessage = ClientMessage | ServerMessage | WheelMessage

// Keep the existing wire values independent of track display order.
const wireTrackNumbers: Record<TrackId, number> = { city: 0, circuit: 1 }

export function encodeLanMessage(message: LanMessage): string {
  if (message.type === 'start' || message.type === 'snapshot') {
    return JSON.stringify({ ...message, track: wireTrackNumbers[message.track] })
  }
  return JSON.stringify(message)
}

export function decodeLanMessage(data: string): LanMessage | undefined {
  let message: { type?: unknown; track?: unknown } | null
  try { message = JSON.parse(data) } catch { return }
  switch (message?.type) {
    case 'start':
    case 'snapshot': {
      const track = tracks.find(({ id }) => wireTrackNumbers[id] === message.track)?.id
      if (track !== undefined) return { ...message, track } as LanMessage
      return
    }
    case 'input':
    case 'lobby':
    case 'wheel-pause':
    case 'wheel-phase':
    case 'wheel-sensors':
      return message as LanMessage
  }
}
