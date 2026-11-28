import { defaultTrackId, riderSlots, type TrackId } from './game-config'
import { minimumPlayers, type Lobby } from './lan-protocol'

export type PairingRole = 'host' | 'guest'
export type PairingState =
  | { phase: 'menu' }
  | { phase: 'lobby' }
  | { phase: 'connecting' }
  | { phase: 'guest-entry' | 'invite-error'; error?: string }
  | { phase: 'preparing'; role: PairingRole }
  | { phase: 'code'; role: PairingRole; text: string }

export const lanFailure = 'Verbindung fehlgeschlagen. Verwende dasselbe LAN ohne Gäste-Isolation, erlaube den lokalen Netzwerkzugriff und erstelle eine neue Einladung.'
export const pairingError = (error: unknown) => error instanceof Error ? error.message : lanFailure

export type LanView = {
  open: boolean
  supported: boolean
  pairing: PairingState
  pairingRevision: number
  lobby?: Lobby
  invitation?: string
  status?: string
  track: TrackId
  starting: boolean
}

export const initialLanView: LanView = {
  open: false,
  supported: true,
  pairing: { phase: 'menu' },
  pairingRevision: 0,
  track: defaultTrackId,
  starting: false,
}

export function canStartLanRace(lobby?: Lobby) {
  return !!lobby && lobby.slot === lobby.host && lobby.players.length >= minimumPlayers &&
    (lobby.phase === 'ready' || lobby.phase === 'finished')
}

export function canInviteLanRider({ lobby, pairing }: LanView) {
  return pairing.phase === 'lobby' && !!lobby && lobby.slot === lobby.host && lobby.players.length < riderSlots.length &&
    (lobby.phase === 'ready' || lobby.phase === 'finished')
}
