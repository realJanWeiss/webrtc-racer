export type RacePhase = 'ready' | 'countdown' | 'racing' | 'paused' | 'finished'

export function isDrivingPhase(phase: RacePhase) {
  return phase === 'countdown' || phase === 'racing'
}

export const laps = 3
export const maxSpeed = 76
export const countdownSeconds = import.meta.env?.MODE === 'playwright' &&
  Reflect.get(globalThis, 'shortRaceCountdown') === true ? 0.1 : 3

export const primaryRiderSlot = 0
export const riderSlots = [
  { distance: -9.6, lateral: 1.35, color: '#67d8ff' },
  { distance: -3, lateral: -2.45, color: '#ff547f' },
  { distance: -6.9, lateral: 3.25, color: '#ffd264' },
  { distance: -12, lateral: -1.9, color: '#ad8bff' },
] as const

export const tracks = [
  {
    id: 'city',
    name: 'Night Shift',
    location: 'Stadtstrecke',
    subtitle: 'Großstadt bei Nacht',
    points: [[0, 105], [0, -15], [2, -103], [65, -150], [148, -130], [172, -49], [134, 3], [78, 35], [108, 109], [49, 170], [-2, 156]],
  },
  {
    id: 'circuit',
    name: 'Alpine Ring',
    location: 'Rennstrecke',
    subtitle: 'Rundkurs in den Alpen',
    points: [[0, 100], [0, -30], [-12, -111], [-84, -134], [-129, -75], [-93, -22], [-141, 45], [-100, 121], [-55, 161], [-5, 153]],
  },
] as const

export type Track = (typeof tracks)[number]
export type TrackId = Track['id']
export const defaultTrackId: TrackId = 'city'
export const tracksById = Object.fromEntries(tracks.map(track => [track.id, track])) as Readonly<Record<TrackId, Track>>

export function isTrackId(value: string): value is TrackId {
  return Object.hasOwn(tracksById, value)
}
