import { defaultTrackId, riderSlots, type TrackId } from './game-config'
import type { RaceState } from './race'

type RaceView = Pick<RaceState, 'phase' | 'waitingForLandscape'>

export type RaceHud = Pick<RaceState, 'speed' | 'lap' | 'position' | 'time' | 'count'> & { riderCount: number }

export const initialRaceHud: RaceHud = { speed: 0, lap: 1, position: 3, time: 0, count: '', riderCount: riderSlots.length }

export type GameView = {
  race: RaceView
  track: TrackId
  thumbnails: Readonly<Partial<Record<TrackId, string>>>
  status: 'loading' | 'ready' | 'unavailable' | 'load-failed'
  online: boolean
  starting: boolean
  canRotateFullscreen: boolean
  wheel: 'unpaired' | 'connected' | 'disconnected'
}

export const initialGameView: GameView = {
  race: { phase: 'ready', waitingForLandscape: false },
  track: defaultTrackId,
  thumbnails: {},
  status: 'loading',
  online: false,
  starting: false,
  canRotateFullscreen: false,
  wheel: 'unpaired',
}
