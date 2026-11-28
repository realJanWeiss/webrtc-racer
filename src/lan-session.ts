import type { TrackId } from './game-config'
import { LanPairing } from './lan-pairing'
import { invitePrefix } from './lan-peer'
import type { ServerMessage, Snapshot } from './lan-protocol'
import { canInviteLanRider, canStartLanRace, initialLanView, type LanView } from './lan-view'
import type { Controls } from './physics'
import type { RaceDisplay } from './race-display'

type RaceEvents = {
  prepareLobby: () => TrackId | undefined
  unlockAudio: () => void
  readControls: () => Controls | undefined
  startRace: (track: TrackId) => void
  applySnapshot: (snapshot: Snapshot, slot: number) => void
  leaveRace: () => void
}

export class LanSession {
  private readonly dialog: HTMLDialogElement
  private readonly display: RaceDisplay
  private readonly events: RaceEvents
  private readonly onView: (view: LanView) => void
  private readonly timer: number
  readonly pairing: LanPairing
  private view = initialLanView
  private raceId?: number
  private guestFullscreenPending = false
  private startRequest?: symbol
  private disposed = false

  constructor(dialog: HTMLDialogElement, display: RaceDisplay, events: RaceEvents, onView: (view: LanView) => void) {
    this.dialog = dialog
    this.display = display
    this.events = events
    this.onView = onView
    this.pairing = new LanPairing({
      receive: message => this.receive(message),
      change: pairing => this.update({ pairing, pairingRevision: this.view.pairingRevision + 1 }),
      lost: status => {
        void this.leave()
        this.open(status)
      },
    })
    this.timer = window.setInterval(() => {
      if (!this.inRace) return
      const controls = this.events.readControls()
      if (controls) this.pairing.send({ type: 'input', controls })
    }, 33)
  }

  get inRace() {
    return this.raceId !== undefined
  }

  get keepsFullscreen() {
    return this.inRace && this.display.touch.matches && this.isGuest
  }

  private get isGuest() {
    const { lobby } = this.view
    return !!lobby && lobby.slot !== lobby.host
  }

  open(status?: string) {
    const track = this.events.prepareLobby()
    if (track === undefined) return false
    const supported = window.isSecureContext && typeof RTCPeerConnection !== 'undefined' &&
      typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined'
    this.update({ open: true, track, supported, status })
    if (!this.dialog.open) this.dialog.showModal()
    return supported
  }

  openFromButton() {
    this.events.unlockAudio()
    this.open()
  }

  openInvitation() {
    if (!location.hash.startsWith(invitePrefix) || !this.open()) return
    const invitation = location.href
    history.replaceState(history.state, '', location.pathname + location.search)
    if (this.display.touch.matches) this.update({ invitation })
    else void this.pairing.join(invitation)
  }

  async joinFromButton() {
    this.events.unlockAudio()
    this.pairing.guestEntry()
    await this.enterGuestFullscreen()
    const { invitation } = this.view
    if (!invitation || !this.dialog.open) return
    this.update({ invitation: undefined })
    void this.pairing.join(invitation)
  }

  inviteRider() {
    if (canInviteLanRider(this.view)) void this.pairing.invite()
  }

  chooseTrack(track: TrackId) {
    this.update({ track })
  }

  returnToLobby() {
    this.update({ open: true })
    if (this.isGuest) void this.enterGuestFullscreen()
    if (!this.dialog.open) this.dialog.showModal()
  }

  leave() {
    this.guestFullscreenPending = false
    this.startRequest = undefined
    this.pairing.close()
    this.update({ open: false, lobby: undefined, invitation: undefined, starting: false, status: undefined })
    this.dialog.close()
    if (this.inRace) {
      this.raceId = undefined
      this.events.leaveRace()
    }
    return this.display.exit()
  }

  async start() {
    if (this.startRequest || !canStartLanRace(this.view.lobby)) return
    const request = this.startRequest = Symbol()
    this.update({ starting: true })
    await this.display.enter()
    if (this.startRequest !== request) return
    if (this.dialog.open && canStartLanRace(this.view.lobby)) {
      this.pairing.send({ type: 'start', track: this.view.track })
    }
    this.startRequest = undefined
    this.update({ starting: false })
  }

  retryGuestFullscreen() {
    if (!this.guestFullscreenPending) return
    this.guestFullscreenPending = false
    void this.display.enter()
  }

  dispose() {
    this.disposed = true
    this.startRequest = undefined
    window.clearInterval(this.timer)
    this.pairing.close()
    this.dialog.close()
  }

  private enterGuestFullscreen() {
    if (!this.display.touch.matches) return
    // Keep the lobby dialog and its sibling race stage in the fullscreen tree.
    return this.display.enter(document.documentElement, () => {
      if (!this.dialog.open) return
      this.dialog.close()
      this.dialog.showModal()
    })
  }

  private receive(message: ServerMessage) {
    if (message.type === 'lobby') {
      this.update({ lobby: message, status: undefined })
      return
    }
    const { lobby } = this.view
    if (!lobby || (this.raceId !== undefined && message.race < this.raceId)) return

    const starting = this.raceId !== message.race
    if (starting) {
      this.guestFullscreenPending = this.display.touch.matches && this.isGuest && !document.fullscreenElement
      this.raceId = message.race
      this.update({ open: false, starting: false })
      this.events.startRace(message.track)
      this.dialog.close()
    }
    this.events.applySnapshot(message, lobby.slot)
    if (starting) this.display.focus()
  }

  private update(patch: Partial<LanView>) {
    if (this.disposed) return
    this.view = { ...this.view, ...patch }
    this.onView(this.view)
  }
}
