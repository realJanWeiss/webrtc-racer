import { isDrivingPhase, type RacePhase, type TrackId } from './game-config'
import { LanPairing } from './lan-pairing'
import { invitePrefix, wheelInvitePrefix, type ServerMessage, type Snapshot } from './lan-protocol'
import { canInviteLanRider, canStartLanRace, type LanView } from './lan-view'
import type { Controls } from './physics'
import type { RaceDisplay } from './race-display'
import type { ViewStore } from './view-store'

type RaceEvents = {
  prepareLobby: () => TrackId | undefined
  unlockAudio: () => void
  readControls: () => Controls | undefined
  startRace: (track: TrackId) => void
  applySnapshot: (snapshot: Snapshot, slot: number) => void
  leaveRace: () => void
  wheelConnection: (connected: boolean) => void
  wheelPause: (paused: boolean) => void
}

export class LanSession {
  private readonly race?: { dialog?: HTMLDialogElement; display: RaceDisplay; events: RaceEvents }
  private readonly lanView: ViewStore<LanView>
  private readonly timer: number
  readonly pairing: LanPairing
  private raceId?: number
  private wheelInput?: { controls: Controls; receivedAt: number }
  private wheelConnectedAt?: number
  private startRequest?: symbol
  private disposed = false

  constructor(lanView: ViewStore<LanView>, race?: LanSession['race']) {
    this.race = race
    this.lanView = lanView
    this.pairing = new LanPairing({
      receive: message => this.receive(message),
      change: pairing => this.update({ pairing, pairingRevision: this.view.pairingRevision + 1 }),
      lost: status => {
        void this.leave(status)
        if (!this.view.guestOnly) this.open(status)
      },
      wheelInput: controls => {
        this.wheelInput = controls ? { controls, receivedAt: performance.now() } : undefined
      },
      wheelConnection: connected => {
        this.wheelConnectedAt = connected ? performance.now() : undefined
        if (!this.disposed) race?.events.wheelConnection(connected)
        if (!connected) this.update({ status: 'Die Verbindung zum Handy wurde beendet.' })
      },
      wheelPause: paused => race?.events.wheelPause(paused),
      wheelPhase: wheelPhase => this.update({ wheelPhase }),
      wheelSensors: () => this.closeWheelDialog(),
    })
    this.timer = window.setInterval(() => {
      const lastWheelPacket = this.wheelInput?.receivedAt ?? this.wheelConnectedAt
      if (lastWheelPacket !== undefined && performance.now() - lastWheelPacket > 4000) this.pairing.disconnectWheel()
      if (!this.inRace) return
      const controls = race?.events.readControls()
      if (controls) this.pairing.send({ type: 'input', controls })
    }, 33)
  }

  private get view() {
    return this.lanView.getSnapshot()
  }

  get inRace() {
    return this.raceId !== undefined
  }

  get keepsFullscreen() {
    return this.inRace && this.race?.display.touch.matches && this.isGuest
  }

  private get isGuest() {
    const { lobby } = this.view
    return !!lobby && lobby.slot !== lobby.host
  }

  open(status?: string) {
    const track = this.race?.events.prepareLobby()
    if (track === undefined && this.race) return false
    const supported = window.isSecureContext && typeof RTCPeerConnection !== 'undefined' &&
      typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined'
    this.update({ open: true, track: track ?? this.view.track, supported, status: status ?? this.view.status })
    const dialog = this.race?.dialog
    if (!this.view.guestOnly && dialog && !dialog.open) dialog.showModal()
    return supported
  }

  openFromButton() {
    this.race?.events.unlockAudio()
    this.open()
  }

  openInvitation() {
    const wheel = location.hash.startsWith(wheelInvitePrefix)
    if ((!wheel && !location.hash.startsWith(invitePrefix)) || !this.open()) return
    const invitation = location.href
    if (wheel || this.race?.display.touch.matches) this.update({ invitation })
    else void this.pairing.join(invitation)
  }

  openWheel() {
    if (this.open() && this.view.pairing.phase === 'menu') {
      this.update({ status: undefined })
      void this.pairing.inviteWheel()
    }
  }

  closeWheelDialog() {
    this.update({ open: false })
    this.race?.dialog?.close()
  }

  readWheelControls() {
    const input = this.wheelInput
    if (input && performance.now() - input.receivedAt < 350) return input.controls
  }

  sendWheelControls(controls: Controls) {
    const { pairing } = this.view
    if (pairing.phase === 'wheel' && pairing.role === 'guest') this.pairing.send({ type: 'input', controls })
  }

  sendWheelPhase(phase: RacePhase) {
    this.update({ wheelPhase: phase })
    this.pairing.sendWheelPhase(phase)
  }

  sendWheelPause(paused: boolean) {
    const { pairing } = this.view
    if (pairing.phase === 'wheel' && pairing.role === 'guest') this.pairing.sendWheelPause(paused)
  }

  sendWheelSensors() {
    const { pairing } = this.view
    if (pairing.phase === 'wheel' && pairing.role === 'guest') this.pairing.sendWheelSensors()
  }

  join(text: string) {
    const inviteUrl = new URL(location.href)
    const { hash } = new URL(text.trim(), inviteUrl)
    const wheel = hash.startsWith(wheelInvitePrefix)
    if (!this.race && !wheel) throw new Error('Öffne eine Einladung für das Handy-Lenkrad.')
    if (this.race && wheel) {
      inviteUrl.hash = hash
      // Loading the controller page drops the race view and the 3D renderer.
      history.replaceState(history.state, '', inviteUrl)
      location.reload()
      return
    }
    if (hash.startsWith(invitePrefix)) {
      if (!this.view.guestOnly) {
        this.race?.dialog?.close()
        this.update({ guestOnly: true })
      }
      inviteUrl.hash = hash
      history.replaceState(history.state, '', inviteUrl)
    }
    return this.pairing.join(text)
  }

  joinFromButton() {
    this.race?.events.unlockAudio()
    this.pairing.guestEntry()
    const { invitation } = this.view
    if (!invitation || !this.view.open) return
    this.update({ invitation: undefined })
    void this.join(invitation)
  }

  inviteRider() {
    if (canInviteLanRider(this.view)) void this.pairing.invite()
  }

  chooseTrack(track: TrackId) {
    this.update({ track })
  }

  returnToLobby() {
    this.update({ open: true })
    if (this.view.guestOnly) {
      void this.race?.display.fullscreen.exit()
      return
    }
    const dialog = this.race?.dialog
    if (dialog && !dialog.open) dialog.showModal()
  }

  leave(status?: string) {
    const exitFullscreen = this.inRace || !!this.startRequest
    this.startRequest = undefined
    this.pairing.close()
    const { controllerOnly, guestOnly } = this.view
    this.update({
      open: controllerOnly || guestOnly, lobby: undefined, invitation: undefined, starting: false, wheelPhase: 'ready',
      status: guestOnly || controllerOnly ? status ?? 'Verbindung getrennt.' : undefined,
    })
    this.race?.dialog?.close()
    if (this.inRace) {
      this.raceId = undefined
      this.race?.events.leaveRace()
    }
    if (exitFullscreen) return this.race?.display.fullscreen.exit()
  }

  async start() {
    if (!this.race || this.startRequest || !canStartLanRace(this.view.lobby)) return
    const request = this.startRequest = Symbol()
    this.update({ starting: true })
    await this.race.display.fullscreen.enter()
    if (this.startRequest !== request) return
    if (this.race.dialog?.open && canStartLanRace(this.view.lobby)) {
      this.pairing.send({ type: 'start', track: this.view.track })
    }
    this.startRequest = undefined
    this.update({ starting: false })
  }

  dispose() {
    this.disposed = true
    this.startRequest = undefined
    window.clearInterval(this.timer)
    this.pairing.close()
    this.race?.dialog?.close()
  }

  private receive(message: ServerMessage) {
    if (!this.race) return
    const { dialog, display, events } = this.race
    if (message.type === 'lobby') {
      this.update({ lobby: message, status: undefined })
      return
    }
    const { lobby } = this.view
    if (!lobby || (this.raceId !== undefined && message.race < this.raceId)) return

    const starting = this.raceId !== message.race
    const showingGuestStage = this.view.guestOnly && (this.view.open || !this.inRace)
    if (starting) {
      this.raceId = message.race
      this.update({ open: false, starting: false })
      events.startRace(message.track)
      dialog?.close()
      if (!showingGuestStage && this.keepsFullscreen && isDrivingPhase(message.phase) && !document.fullscreenElement) {
        // A remote start may lack user activation. The race screen offers a fullscreen button.
        void display.fullscreen.enter()
      }
    }
    events.applySnapshot(message, lobby.slot)
    if (starting && !showingGuestStage) display.focus()
  }

  private update(patch: Partial<LanView>) {
    if (this.disposed) return
    this.lanView.patch(patch)
  }
}
