import { encodeLanMessage, type ClientMessage, type ServerMessage } from './lan-protocol'

// The URL fragment travels between players and is never sent to the static host.
export const invitePrefix = '#einladung='
const replyPrefix = 'webrtc-racer1.'
const raceChannel = 'webrtc-racer'
const positionsChannel = 'webrtc-racer-positions'
const invalidCode = 'Dieser Code ist ungültig. Bitte den vollständigen Code verwenden.'

async function encodeSdp(sdp: string) {
  const stream = new Blob([sdp]).stream().pipeThrough(new CompressionStream('deflate'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

async function decodeSdp(encoded: string) {
  if (!encoded || encoded.length > 32000) throw new Error(invalidCode)
  try {
    const bytes = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0))
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    const decoder = new TextDecoder()
    let sdp = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      sdp += decoder.decode(value, { stream: true })
      if (sdp.length > 64000) {
        await reader.cancel()
        throw new Error()
      }
    }
    sdp += decoder.decode()
    if (!sdp.startsWith('v=0') || !sdp.includes('m=application ')) throw new Error()
    return sdp
  } catch {
    throw new Error(invalidCode)
  }
}

export function readInvite(text: string) {
  const url = new URL(text.trim(), location.href)
  const parts = url.hash.slice(invitePrefix.length).split('.')
  if (!url.hash.startsWith(invitePrefix) || parts.length !== 2 || !/^[a-f\d]{16}$/.test(parts[0])) {
    throw new Error('Dieser Link enthält keine gültige Einladung.')
  }
  return { id: parts[0], offer: parts[1] }
}

type PeerEvents = {
  open: () => void
  message: (data: string) => void
  lost: () => void
}

export class LanPeer {
  private connection = new RTCPeerConnection({ iceServers: [] })
  private channel?: RTCDataChannel
  private positions?: RTCDataChannel
  private stopped = new AbortController()
  private timeout?: number
  private events: PeerEvents
  readonly id: string

  constructor(events: PeerEvents, id = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')) {
    this.id = id
    this.events = events
    this.connection.ondatachannel = ({ channel }) => this.attach(channel)
    this.connection.onconnectionstatechange = () => {
      if (this.connection.connectionState === 'failed') this.lost()
    }
  }

  async invite() {
    this.attach(this.connection.createDataChannel(raceChannel))
    this.attach(this.connection.createDataChannel(positionsChannel, { ordered: false, maxRetransmits: 0 }))
    const sdp = await this.gather(await this.connection.createOffer())
    const url = new URL(location.href)
    url.hash = invitePrefix + this.id + '.' + await encodeSdp(sdp)
    return url.href
  }

  async reply(offer: string) {
    await this.connection.setRemoteDescription({ type: 'offer', sdp: await decodeSdp(offer) })
    const sdp = await this.gather(await this.connection.createAnswer())
    const reply = replyPrefix + this.id + '.' + await encodeSdp(sdp)
    // A cancelled invitation cannot notify a guest until the data channel opens.
    if (!this.stopped.signal.aborted && this.channel?.readyState !== 'open') {
      this.timeout = window.setTimeout(() => this.lost(), 120000)
    }
    return reply
  }

  async accept(text: string) {
    const [prefix, id, encoded, ...extra] = text.trim().split('.')
    if (prefix + '.' !== replyPrefix || !encoded || extra.length) throw new Error(invalidCode)
    if (id !== this.id) throw new Error('Diese Antwort gehört zu einer anderen Einladung.')
    await this.connection.setRemoteDescription({ type: 'answer', sdp: await decodeSdp(encoded) })
    if (this.channel?.readyState !== 'open') this.timeout = window.setTimeout(() => this.lost(), 20000)
  }

  send(message: ClientMessage | ServerMessage) {
    if (this.channel?.readyState !== 'open') return
    const routine = message.type === 'snapshot' && message.sequence > 0 && message.phase !== 'finished'
    const channel = routine && this.positions?.readyState === 'open' ? this.positions : this.channel
    if (channel === this.positions && channel.bufferedAmount > 0) return
    if (channel.bufferedAmount > 128 * 1024) {
      this.lost()
      return
    }
    try {
      channel.send(encodeLanMessage(message))
    } catch {
      this.lost()
    }
  }

  close() {
    clearTimeout(this.timeout)
    this.stopped.abort()
    this.channel?.close()
    this.connection.close()
  }

  private lost() {
    if (this.stopped.signal.aborted) return
    this.close()
    this.events.lost()
  }

  private attach(channel: RTCDataChannel) {
    if (channel.label === positionsChannel && !this.positions) {
      this.positions = channel
    } else if (channel.label === raceChannel && !this.channel) {
      this.channel = channel
      channel.onopen = () => {
        clearTimeout(this.timeout)
        if (!this.stopped.signal.aborted) this.events.open()
      }
      channel.onclose = channel.onerror = () => this.lost()
    } else {
      channel.close()
      return
    }
    channel.onmessage = ({ data }) => {
      if (!this.stopped.signal.aborted && typeof data === 'string') this.events.message(data)
    }
  }

  private async gather(description: RTCSessionDescriptionInit) {
    const pc = this.connection
    await pc.setLocalDescription(description)
    // Both directions get one QR each, so wait for the LAN candidates before encoding.
    if (pc.iceGatheringState !== 'complete') {
      const signal = this.stopped.signal
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          clearTimeout(timeout)
          signal.removeEventListener('abort', abort)
          pc.removeEventListener('icegatheringstatechange', check)
        }
        const abort = () => { cleanup(); reject(new Error('Einladung beendet.')) }
        const check = () => {
          if (pc.iceGatheringState === 'complete') { cleanup(); resolve() }
        }
        const timeout = window.setTimeout(() => {
          cleanup()
          reject(new Error('Keine LAN-Verbindung gefunden. Prüfe WLAN und lokale Netzwerkfreigabe.'))
        }, 12000)
        pc.addEventListener('icegatheringstatechange', check)
        signal.addEventListener('abort', abort)
        if (signal.aborted) abort()
        else check()
      })
    }
    const sdp = pc.localDescription?.sdp
    if (!sdp?.includes('a=candidate:')) throw new Error('Keine LAN-Adresse gefunden. Erlaube dem Browser den Zugriff auf das lokale Netzwerk.')
    return sdp
  }
}
