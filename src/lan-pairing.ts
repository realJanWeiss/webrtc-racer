import { LanHost } from './lan-host'
import { LanPeer, readInvite } from './lan-peer'
import { primaryRiderSlot } from './game-config'
import { decodeLanMessage, type ClientMessage, type ServerMessage } from './lan-protocol'
import { lanFailure, pairingError, type PairingState } from './lan-view'

export class LanPairing {
  private host?: LanHost
  private guest?: LanPeer
  private pending?: LanPeer
  private readonly riders = new Set<LanPeer>()
  private readonly events: {
    receive: (message: ServerMessage) => void
    change: (state: PairingState) => void
    lost: (reason: string) => void
  }

  constructor(events: LanPairing['events']) {
    this.events = events
  }

  hostGame() {
    if (this.host || this.guest || this.pending) return
    this.host = new LanHost()
    this.events.change({ phase: 'lobby' })
    this.host.add(this.events.receive)
    void this.invite()
  }

  guestEntry() {
    if (!this.host && !this.guest && !this.pending) this.events.change({ phase: 'guest-entry' })
  }

  async invite() {
    const host = this.host
    if (!host || this.pending) return
    this.events.change({ phase: 'preparing', role: 'host' })
    let slot: number | undefined
    let peer: LanPeer | undefined
    try {
      const rider = new LanPeer({
        open: () => {
          if (this.pending !== rider) return
          try {
            slot = host.add(message => rider.send(message))
            if (this.pending !== rider) {
              host.remove(slot)
              return
            }
            this.pending = undefined
            this.riders.add(rider)
            this.events.change({ phase: 'lobby' })
          } catch (error) {
            this.inviteError(pairingError(error))
          }
        },
        message: data => {
          if (slot === undefined || data.length > 1024) return
          const message = decodeLanMessage(data)
          if (message?.type === 'start' || message?.type === 'input') host.receive(slot, message)
        },
        lost: () => {
          if (slot !== undefined) {
            this.riders.delete(rider)
            host.remove(slot)
          } else if (this.pending === rider) this.inviteError(lanFailure)
        },
      })
      this.pending = peer = rider
      const text = await rider.invite()
      if (this.pending === rider) this.events.change({ phase: 'code', role: 'host', text })
    } catch (error) {
      if (this.pending === peer) this.inviteError(pairingError(error))
    }
  }

  async join(text: string) {
    if (this.pending || this.guest || this.host) return
    this.events.change({ phase: 'preparing', role: 'guest' })
    let peer: LanPeer | undefined
    try {
      const { id, offer } = readInvite(text)
      const host = new LanPeer({
        open: () => {
          if (this.pending !== host) return
          this.guest = host
          this.pending = undefined
          this.events.change({ phase: 'lobby' })
        },
        message: data => {
          const message = decodeLanMessage(data)
          if (message?.type === 'snapshot' || message?.type === 'lobby') this.events.receive(message)
        },
        lost: () => {
          if (this.pending !== host && this.guest !== host) return
          const reason = this.guest
            ? 'Die Verbindung zum Gastgeber wurde beendet.'
            : 'Verbindung nicht zustande gekommen. Prüfe das lokale Netzwerk und lass dir eine neue Einladung zeigen.'
          this.events.lost(reason)
        },
      }, id)
      this.pending = peer = host
      const reply = await host.reply(offer)
      if (this.pending === host) this.events.change({ phase: 'code', role: 'guest', text: reply })
    } catch (error) {
      if (this.pending !== peer) return
      this.closePending()
      this.events.change({ phase: 'guest-entry', error: pairingError(error) })
    }
  }

  async accept(text: string) {
    const peer = this.pending
    if (!this.host || !peer) return
    try {
      await peer.accept(text)
      if (this.pending === peer) this.events.change({ phase: 'connecting' })
    } catch (error) {
      if (this.pending === peer) throw error
    }
  }

  send(message: ClientMessage) {
    if (this.host) {
      if (message.type === 'start') this.cancelInvite()
      this.host.receive(primaryRiderSlot, message)
    } else this.guest?.send(message)
  }

  cancelInvite() {
    if (!this.host) return
    this.closePending()
    this.events.change({ phase: 'lobby' })
  }

  close() {
    this.closePending()
    this.guest?.close()
    this.guest = undefined
    for (const peer of this.riders) peer.close()
    this.riders.clear()
    this.host?.close()
    this.host = undefined
    this.events.change({ phase: 'menu' })
  }

  private closePending() {
    this.pending?.close()
    this.pending = undefined
  }

  private inviteError(message: string) {
    this.closePending()
    this.events.change({ phase: 'invite-error', error: message })
  }
}
