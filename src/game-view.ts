import type { RaceState } from './race'

type HudState = Omit<RaceState, 'riders' | 'route' | 'slot'> & { riderCount: number }

export type GameView = {
  race?: HudState
  track: number
  thumbnails: readonly string[]
  status: 'loading' | 'ready' | 'unavailable' | 'load-failed'
  online: boolean
  starting: boolean
  canRotateFullscreen: boolean
}

export const initialGameView: GameView = {
  track: 0,
  thumbnails: [],
  status: 'loading',
  online: false,
  starting: false,
  canRotateFullscreen: false,
}
