import { encodeLanMessage, invitePrefix, wheelInvitePrefix, type ClientMessage, type ServerMessage, type WheelMessage } from './lan-protocol'
import { answerInvite, createInvite, WebRtcPairingError, type WebRtcChannel, type WebRtcInvite, type WebRtcPairingOptions, type WebRtcPeer } from 'webrtc-serverless-pairing'

const snapshotChannelName = 'webrtc-racer-positions'

export function isWheelInvitation(url: string) {
  return new URL(url.trim(), location.href).hash.startsWith(wheelInvitePrefix)
}

const pairingErrors: Record<WebRtcPairingError['code'], string> = {
  'invalid-invite': 'Dieser Link enthält keine gültige Einladung.',
  'invalid-code': 'Dieser Code ist ungültig. Bitte den vollständigen Code verwenden.',
  'wrong-invite': 'Diese Antwort gehört zu einer anderen Einladung.',
  'answer-in-progress': 'Eine Antwort wird bereits verarbeitet.',
  'invite-used': 'Diese Einladung wurde bereits verwendet.',
  'closed': 'Einladung beendet.',
  'ice-timeout': 'Keine LAN-Verbindung gefunden. Prüfe WLAN und lokale Netzwerkfreigabe.',
  'no-candidates': 'Keine LAN-Adresse gefunden. Erlaube dem Browser den Zugriff auf das lokale Netzwerk.',
  'connection-timeout': 'Zeitüberschreitung beim Verbinden.',
  'connection-failed': 'Verbindung fehlgeschlagen.',
  'channel-failed': 'Der Datenkanal konnte nicht geöffnet werden.',
  'channel-timeout': 'Zeitüberschreitung beim Öffnen des Datenkanals.',
}

function localizePairingError(error: unknown) {
  return error instanceof WebRtcPairingError ? new Error(pairingErrors[error.code], { cause: error }) : error
}

type PeerEvents = {
  open: () => void
  message: (data: string) => void
  lost: () => void
}

export class LanPeer {
  private readonly stopped = new AbortController()
  private readonly options: WebRtcPairingOptions
  private readonly events: PeerEvents
  private invitation?: WebRtcInvite
  private peer?: WebRtcPeer
  private snapshots?: WebRtcChannel

  constructor(events: PeerEvents) {
    this.events = events
    this.options = {
      signal: this.stopped.signal,
      onMessage: events.message,
      onLost: events.lost,
    }
  }

  async invite(prefix = invitePrefix) {
    const invitation = await createInvite(this.options).catch(error => { throw localizePairingError(error) })
    this.invitation = invitation
    const url = new URL(location.href)
    url.hash = prefix + invitation.urlToken
    return url.href
  }

  async reply(text: string) {
    const { hash } = new URL(text.trim(), location.href)
    const prefix = hash.startsWith(wheelInvitePrefix) ? wheelInvitePrefix : invitePrefix
    if (!hash.startsWith(prefix)) throw new Error(pairingErrors['invalid-invite'])
    const options: WebRtcPairingOptions = prefix === wheelInvitePrefix ? this.options : {
      ...this.options,
      onChannel: channel => {
        if (channel.name === snapshotChannelName && channel.delivery === 'unreliable') {
          channel.onMessage = this.events.message
        } else {
          channel.close()
        }
      },
    }
    const answer = await answerInvite(hash.slice(prefix.length), options).catch(error => {
      throw localizePairingError(error)
    })
    void answer.waitForPeer().then(peer => this.open(peer), () => {
      if (!this.stopped.signal.aborted) this.events.lost()
    })
    return { urlToken: answer.urlToken, qrText: answer.qrText }
  }

  async accept(text: string, sendSnapshots: boolean, onConnecting: () => void) {
    if (!this.invitation) throw new Error(pairingErrors.closed)
    let peer: WebRtcPeer
    try {
      peer = await this.invitation.acceptAnswer(text, { onConnecting })
    } catch (error) {
      if (error instanceof WebRtcPairingError && (error.code === 'connection-failed' || error.code === 'connection-timeout')) {
        if (!this.stopped.signal.aborted) this.events.lost()
        return
      }
      throw localizePairingError(error)
    }
    this.open(peer)
    if (sendSnapshots && !this.stopped.signal.aborted) void this.openSnapshotChannel(peer)
  }

  send(message: ClientMessage | ServerMessage | WheelMessage) {
    if (!this.peer) return
    const routine = message.type === 'snapshot' && message.sequence > 0 && message.phase !== 'finished'
    const data = encodeLanMessage(message)
    if (routine && this.snapshots && this.snapshots.send(data) !== 'not-open') return
    if (this.peer.send(data) === 'backpressure') {
      this.close()
      this.events.lost()
    }
  }

  close() {
    this.stopped.abort()
    this.peer?.close()
  }

  private async openSnapshotChannel(peer: WebRtcPeer) {
    try {
      const channel = await peer.openChannel(snapshotChannelName, {
        delivery: 'unreliable',
        onClose: () => { this.snapshots = undefined },
      })
      if (!this.stopped.signal.aborted) this.snapshots = channel
    } catch {
      // The default channel can still carry snapshots if the optional channel fails to open.
    }
  }

  private open(peer: WebRtcPeer) {
    if (this.stopped.signal.aborted) {
      peer.close()
      return
    }
    this.peer = peer
    this.events.open()
  }
}
