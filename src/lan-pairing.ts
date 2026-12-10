import { LanHost } from './lan-host'
import { isWheelInvitation, LanPeer } from './lan-peer'
import { primaryRiderSlot, type RacePhase } from './game-config'
import { decodeLanMessage, validateControls, wheelInvitePrefix, type ClientMessage, type ServerMessage } from './lan-protocol'
import type { Controls } from './physics'
import { lanFailure, pairingError, type PairingState } from './lan-view'

export class LanPairing {
  private host?: LanHost
  private guest?: LanPeer
  private wheel?: LanPeer
  private pending?: LanPeer
  private readonly riders = new Set<LanPeer>()
  private readonly events: {
    receive: (message: ServerMessage) => void
    change: (state: PairingState) => void
    lost: (reason: string) => void
    wheelInput: (controls: Controls | undefined) => void
    wheelConnection: (connected: boolean) => void
    wheelPause: (paused: boolean) => void
    wheelPhase: (phase: RacePhase) => void
    wheelSensors: () => void
  }

  constructor(events: LanPairing['events']) {
    this.events = events
  }

  hostGame() {
    if (this.host || this.guest || this.pending || this.wheel) return
    this.host = new LanHost()
    this.events.change({ phase: 'lobby' })
    this.host.add(this.events.receive)
    void this.invite()
  }

  guestEntry() {
    if (!this.host && !this.guest && !this.pending && !this.wheel) this.events.change({ phase: 'guest-entry' })
  }

  async inviteWheel() {
    if (this.host || this.guest || this.pending || this.wheel) return
    let sensorsActive = false
    const peer = new LanPeer({
      open: () => {
        if (this.pending !== peer) return
        this.pending = undefined
        this.wheel = peer
        this.events.change({ phase: 'wheel', role: 'host' })
        this.events.wheelConnection(true)
      },
      message: data => {
        if (this.wheel !== peer || data.length > 1024) return
        const message = decodeLanMessage(data)
        if (message?.type === 'wheel-sensors' && !sensorsActive) {
          sensorsActive = true
          this.events.wheelSensors()
        }
        if (message?.type === 'wheel-pause' && typeof message.paused === 'boolean') this.events.wheelPause(message.paused)
        if (message?.type !== 'input') return
        const controls = validateControls(message.controls)
        if (controls) this.events.wheelInput(controls)
      },
      lost: () => {
        if (this.pending === peer) this.inviteError(lanFailure)
        if (this.wheel === peer) this.disconnectWheel()
      },
    })
    this.pending = peer
    this.events.change({ phase: 'preparing', role: 'host' })
    try {
      const text = await peer.invite(wheelInvitePrefix)
      if (this.pending === peer) this.events.change({ phase: 'code', role: 'host', text })
    } catch (error) {
      if (this.pending === peer) this.inviteError(pairingError(error))
    }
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
    if (this.pending || this.guest || this.host || this.wheel) return
    this.events.change({ phase: 'preparing', role: 'guest' })
    let peer: LanPeer | undefined
    try {
      const wheel = isWheelInvitation(text)
      const host = new LanPeer({
        open: () => {
          if (this.pending !== host) return
          this.guest = host
          this.pending = undefined
          this.events.change(wheel ? { phase: 'wheel', role: 'guest' } : { phase: 'lobby' })
        },
        message: data => {
          const message = decodeLanMessage(data)
          if (wheel && message?.type === 'wheel-phase') this.events.wheelPhase(message.phase)
          if (!wheel && (message?.type === 'snapshot' || message?.type === 'lobby')) this.events.receive(message)
        },
        lost: () => {
          if (this.pending !== host && this.guest !== host) return
          const reason = this.guest
            ? 'Die Verbindung zum Gastgeber wurde beendet.'
            : 'Verbindung nicht zustande gekommen. Prüfe das lokale Netzwerk und lass dir eine neue Einladung zeigen.'
          this.events.lost(reason)
        },
      })
      this.pending = peer = host
      const { urlToken, qrText } = await host.reply(text)
      if (this.pending === host) this.events.change({ phase: 'code', role: 'guest', text: urlToken, qrText })
    } catch (error) {
      if (this.pending !== peer) return
      this.closePending()
      this.events.change({ phase: 'guest-entry', error: pairingError(error) })
    }
  }

  async accept(text: string) {
    const peer = this.pending
    if (!peer) return
    try {
      await peer.accept(text, Boolean(this.host), () => {
        if (this.pending === peer) this.events.change({ phase: 'connecting' })
      })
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

  sendWheelPhase(phase: RacePhase) {
    this.wheel?.send({ type: 'wheel-phase', phase })
  }

  sendWheelPause(paused: boolean) {
    this.guest?.send({ type: 'wheel-pause', paused })
  }

  sendWheelSensors() {
    this.guest?.send({ type: 'wheel-sensors' })
  }

  disconnectWheel() {
    if (this.closeWheel()) this.events.change({ phase: 'menu' })
  }

  cancelInvite() {
    this.closePending()
    this.events.change({ phase: this.host ? 'lobby' : 'menu' })
  }

  close() {
    this.closePending()
    this.closeWheel()
    this.guest?.close()
    this.guest = undefined
    for (const peer of this.riders) peer.close()
    this.riders.clear()
    this.host?.close()
    this.host = undefined
    this.events.change({ phase: 'menu' })
  }

  private closeWheel() {
    const wheel = this.wheel
    if (!wheel) return false
    this.wheel = undefined
    wheel.close()
    this.events.wheelInput(undefined)
    this.events.wheelConnection(false)
    return true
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
