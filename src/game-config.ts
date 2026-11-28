export type RacePhase = 'ready' | 'countdown' | 'racing' | 'paused' | 'finished'

export function isDrivingPhase(phase: RacePhase) {
  return phase === 'countdown' || phase === 'racing'
}

export const laps = 3
export const colors = ['#67d8ff', '#ff547f', '#ffd264', '#ad8bff']
export const maxSpeed = 76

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
