import { defaultTrackId, type TrackId } from './game-config'
import type { RaceState } from './race'

type HudState = Omit<RaceState, 'riders' | 'route' | 'slot'> & { riderCount: number }

export type GameView = {
  race?: HudState
  track: TrackId
  thumbnails: Readonly<Partial<Record<TrackId, string>>>
  status: 'loading' | 'ready' | 'unavailable' | 'load-failed'
  online: boolean
  starting: boolean
  canRotateFullscreen: boolean
}

export const initialGameView: GameView = {
  track: defaultTrackId,
  thumbnails: {},
  status: 'loading',
  online: false,
  starting: false,
  canRotateFullscreen: false,
}
