import { LanPairing } from './lan-pairing'
import { invitePrefix } from './lan-peer'
import { minimumPlayers, type Lobby, type ServerMessage, type Snapshot } from './lan-protocol'
import type { Controls } from './physics'
import type { RaceDisplay } from './race-display'
import { colors } from './simulation'
import { element } from './ui'

type RaceEvents = {
  prepareLobby: () => number | undefined
  unlockAudio: () => void
  readControls: () => Controls | undefined
  startRace: (track: number) => void
  applySnapshot: (snapshot: Snapshot, slot: number) => void
  leaveRace: () => void
}

export class LanSession {
  readonly dialog = element<HTMLDialogElement>('lan-dialog')

  private readonly status = element('lan-status')
  private readonly roster = element('lan-roster')
  private readonly track = element<HTMLSelectElement>('lan-track')
  private readonly trackLabel = element('lan-track-label')
  private readonly startButton = element<HTMLButtonElement>('lan-start')
  private readonly display: RaceDisplay
  private readonly events: RaceEvents
  private readonly pairing: LanPairing
  private lobby?: Lobby
  private invitation?: string
  private raceId?: number
  private guestFullscreenPending = false

  constructor(stage: HTMLElement, display: RaceDisplay, events: RaceEvents) {
    this.display = display
    this.events = events
    this.pairing = new LanPairing(message => this.receive(message), reason => {
      this.leave()
      this.open()
      this.status.textContent = reason
    })

    element('lan').addEventListener('click', () => {
      this.events.unlockAudio()
      this.open()
    })
    element('pair-join').addEventListener('click', async () => {
      this.events.unlockAudio()
      await this.enterGuestFullscreen()
      if (!this.invitation) return
      void this.pairing.join(this.invitation)
      this.invitation = undefined
    })
    this.startButton.addEventListener('click', () => void this.start())
    element('lan-leave').addEventListener('click', () => this.leave())
    element('lan-exit').addEventListener('click', () => this.leave())
    element('lan-fullscreen').addEventListener('click', () => {
      void this.display.enter()
      this.display.focus()
    })
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault()
      this.leave()
    })
    window.addEventListener('pagehide', () => this.leave())
    window.setInterval(() => {
      if (!this.inRace) return
      const controls = this.events.readControls()
      if (controls) this.pairing.send({ type: 'input', controls })
    }, 33)

    // Retry on the next local gesture if the guest has left fullscreen since joining.
    stage.addEventListener('pointerup', () => {
      if (!this.guestFullscreenPending) return
      this.guestFullscreenPending = false
      void this.display.enter()
    })
  }

  get inRace() {
    return this.raceId !== undefined
  }

  get keepsFullscreen() {
    return this.inRace && this.display.touch.matches && this.isGuest
  }

  private get isGuest() {
    return this.lobby?.slot !== this.lobby?.host
  }

  openInvitation() {
    if (!location.hash.startsWith(invitePrefix) || !this.open()) return
    const invitation = location.href
    history.replaceState(history.state, '', location.pathname + location.search)
    if (this.display.touch.matches) {
      this.invitation = invitation
      element('pair-host').hidden = true
      this.status.textContent = 'Tippe auf „Spiel beitreten“, um die Einladung anzunehmen.'
    } else {
      void this.pairing.join(invitation)
    }
  }

  returnToLobby() {
    this.refreshLobby()
    if (this.isGuest) void this.enterGuestFullscreen()
    this.dialog.showModal()
  }

  leave() {
    this.invitation = undefined
    element('pair-host').hidden = false
    this.guestFullscreenPending = false
    this.pairing.close()
    this.lobby = undefined
    this.dialog.close()
    if (this.inRace) {
      this.raceId = undefined
      this.events.leaveRace()
    }
    return this.display.exit()
  }

  private open() {
    const selectedTrack = this.events.prepareLobby()
    if (selectedTrack === undefined) return false
    this.track.value = String(selectedTrack)
    this.startButton.hidden = this.roster.hidden = this.trackLabel.hidden = true
    this.status.textContent = 'Spielt mit 2–4 Fahrern im selben WLAN oder LAN.'
    if (!this.dialog.open) this.dialog.showModal()
    const supported = window.isSecureContext && typeof RTCPeerConnection !== 'undefined' &&
      typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined'
    element('lan-pairing').hidden = !supported
    if (!supported) this.status.textContent = 'Öffne das Spiel über HTTPS oder localhost in einem Browser mit WebRTC-Unterstützung.'
    return supported
  }

  private async start() {
    if (!this.lobby || this.startButton.disabled) return
    this.startButton.disabled = true
    await this.display.enter()
    if (this.lobby && this.dialog.open) {
      this.pairing.send({ type: 'start', track: Number(this.track.value) })
    }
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
      this.lobby = message
      this.refreshLobby()
      return
    }
    if (!this.lobby || (this.raceId !== undefined && message.race < this.raceId)) return

    const starting = this.raceId !== message.race
    if (starting) {
      this.guestFullscreenPending = this.display.touch.matches && this.isGuest && !document.fullscreenElement
      this.raceId = message.race
      this.events.startRace(message.track)
      this.dialog.close()
    }
    this.events.applySnapshot(message, this.lobby.slot)
    if (starting) this.display.focus()
  }

  private refreshLobby() {
    if (!this.lobby) return
    this.pairing.lobby(this.lobby)
    const { host, slot: ownSlot, players, phase } = this.lobby
    const isHost = ownSlot === host
    const canStart = phase === 'ready' || phase === 'finished'
    const enoughPlayers = players.length >= minimumPlayers
    this.roster.hidden = false
    this.roster.replaceChildren(...players.map(slot => {
      const rider = document.createElement('li')
      rider.style.setProperty('--rider-color', colors[slot])
      const role = slot === host ? 'Gastgeber' : `Fahrer ${slot + 1}`
      rider.textContent = slot === ownSlot ? `${role} (du)` : role
      return rider
    }))
    this.trackLabel.hidden = this.startButton.hidden = !canStart || !isHost || !enoughPlayers
    this.startButton.disabled = !enoughPlayers
    const message = !canStart ? 'Das Rennen läuft noch.'
      : !enoughPlayers ? 'Lade jemanden ein, um zu starten.'
      : isHost ? 'Wähle die Strecke und starte das Rennen.' : 'Du bist verbunden. Der Gastgeber startet das Rennen.'
    this.status.textContent = `${players.length} von ${colors.length} Fahrerplätzen belegt. ${message}`
  }
}
