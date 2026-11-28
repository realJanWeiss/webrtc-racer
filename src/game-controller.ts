import { isDrivingPhase, type TrackId } from './game-config'
import { initialGameView, initialRaceHud, type GameView, type RaceHud } from './game-view'
import { LanSession } from './lan-session'
import type { LanView } from './lan-view'
import { Minimap } from './minimap'
import { Race, type RaceState } from './race'
import { RaceDisplay } from './race-display'
import { idleControls } from './simulation'
import { bindTouchControls } from './touch-controls'

type GameElements = {
  canvas: HTMLCanvasElement
  map: HTMLCanvasElement
  stage: HTMLElement
  help: HTMLDialogElement
  lobby: HTMLDialogElement
  stick: HTMLElement
  pedals: HTMLElement
}

const arrowKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

export class GameController {
  readonly lan: LanSession

  private readonly elements: GameElements
  private readonly onView: (view: GameView) => void
  private readonly onHud: (hud: RaceHud) => void
  private readonly display: RaceDisplay
  private readonly minimap: Minimap
  private readonly lifecycle = new AbortController()
  private readonly resetTouch: () => void
  private view = initialGameView
  private hud = initialRaceHud
  private race?: Race

  constructor(elements: GameElements, onView: (view: GameView) => void, onHud: (hud: RaceHud) => void, onLanView: (view: LanView) => void) {
    this.elements = elements
    this.onView = onView
    this.onHud = onHud
    this.display = new RaceDisplay(elements.stage)
    this.minimap = new Minimap(elements.map)
    const { signal } = this.lifecycle
    this.lan = new LanSession(elements.lobby, this.display, {
      prepareLobby: () => {
        if (!this.race) return
        this.race.setPortrait(this.display.portrait.matches)
        return this.view.track
      },
      unlockAudio: () => this.race?.unlockAudio(),
      readControls: () => {
        if (!this.race || !isDrivingPhase(this.phase)) return
        return elements.help.open || document.hidden || !document.hasFocus() ? idleControls : this.race.controls()
      },
      startRace: track => {
        this.blur()
        this.update({ track })
      },
      applySnapshot: (snapshot, slot) => this.race?.applySnapshot(snapshot, slot),
      leaveRace: () => {
        this.resetTouch()
        this.selectTrack(this.view.track)
      },
    }, onLanView)
    this.resetTouch = bindTouchControls(
      elements.stick,
      elements.pedals,
      () => !elements.help.open && !elements.lobby.open && !this.view.race.waitingForLandscape && isDrivingPhase(this.phase),
      controls => this.race?.setTouchControls(controls),
      signal,
    )
  }

  private get phase() {
    return this.view.race.phase
  }

  mount(initialTrack: TrackId) {
    try {
      this.race = new Race(this.elements.canvas, state => this.publishRace(state))
      if (initialTrack !== this.view.track) this.selectTrack(initialTrack)
      const thumbnails = this.race.thumbnails()
      this.race.run()
      this.update({ thumbnails, status: 'ready', canRotateFullscreen: this.display.fullscreen.canRotate })
    } catch (error) {
      console.error(error)
      this.race?.dispose()
      this.race = undefined
      this.update({ status: 'unavailable' })
    }
    this.lan.openInvitation()
    this.bindEvents()
  }

  selectTrack(track: TrackId) {
    this.update({ track })
    this.race?.select(track)
  }

  async start() {
    const race = this.race
    if (!race || this.view.starting) return
    this.update({ starting: true })
    race.unlockAudio()
    await this.display.fullscreen.enter()
    if (this.lifecycle.signal.aborted) return
    this.update({ starting: false })
    race.start(this.display.portrait.matches)
    this.display.focus()
  }

  pause() {
    this.race?.togglePause()
  }

  continueRace() {
    if (this.lan.inRace) this.lan.returnToLobby()
    else if (this.phase === 'finished') void this.start()
    else {
      this.race?.togglePause()
      this.fullscreen()
    }
  }

  async backToTracks() {
    if (this.lan.inRace) await this.lan.leave()
    else {
      this.selectTrack(this.view.track)
      await this.display.fullscreen.exit()
    }
    return this.view.track
  }

  showHelp() {
    this.elements.help.showModal()
    this.blur()
  }

  fullscreen() {
    void this.display.fullscreen.enter()
    this.display.focus()
  }

  focusRace() {
    this.display.focus()
  }

  requestLandscape() {
    void this.display.fullscreen.enter()
  }

  dispose() {
    this.lifecycle.abort()
    this.lan.dispose()
    this.race?.dispose()
    void this.display.fullscreen.exit()
  }

  private blur() {
    this.resetTouch()
    this.race?.blur()
  }

  private publishRace({ riders, route, slot, phase, waitingForLandscape, count, speed, lap, position, time }: RaceState) {
    const previous = this.view.race
    const active = isDrivingPhase(phase)
    if (waitingForLandscape && !previous.waitingForLandscape) this.resetTouch()
    if (phase !== previous.phase) {
      if (!active) this.resetTouch()
      // A mobile guest can receive a rematch without another local start gesture.
      if (phase === 'finished' && !this.lan.keepsFullscreen) void this.display.fullscreen.exit()
    }
    this.minimap.draw({ riders, route, slot })
    const riderCount = riders.filter(rider => rider.active).length
    const hud = this.hud
    if (speed !== hud.speed || lap !== hud.lap || position !== hud.position || time !== hud.time ||
      count !== hud.count || riderCount !== hud.riderCount) {
      this.hud = { speed, lap, position, time, count, riderCount }
      this.onHud(this.hud)
    }
    const online = this.lan.inRace
    if (phase !== previous.phase || waitingForLandscape !== previous.waitingForLandscape) {
      this.update({ race: { phase, waitingForLandscape }, online })
    } else if (online !== this.view.online) {
      this.update({ online })
    }
  }

  private bindEvents() {
    const { help, lobby } = this.elements
    const options = { signal: this.lifecycle.signal }
    this.display.portrait.addEventListener('change', event => this.race?.setPortrait(event.matches), options)
    document.addEventListener('fullscreenchange', () => {
      this.update({ canRotateFullscreen: this.display.fullscreen.canRotate })
      if (!document.fullscreenElement) this.blur()
    }, options)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.blur()
    }, options)
    window.addEventListener('pagehide', () => void this.lan.leave(), options)
    window.addEventListener('blur', () => this.blur(), options)
    window.addEventListener('keydown', event => {
      if (help.open || lobby.open || this.view.race.waitingForLandscape) return
      if (!this.lan.inRace && event.key === 'Escape' && !event.repeat && (isDrivingPhase(this.phase) || this.phase === 'paused')) {
        event.preventDefault()
        this.race?.togglePause()
        if (this.phase !== 'paused') this.display.focus()
      }
      if (!arrowKeys.has(event.key) || !isDrivingPhase(this.phase)) return
      event.preventDefault()
      this.race?.setKey(event.key, true)
    }, options)
    window.addEventListener('keyup', event => this.race?.setKey(event.key, false), options)
  }

  private update(patch: Partial<GameView>) {
    if (this.lifecycle.signal.aborted) return
    if ((Object.keys(patch) as (keyof GameView)[]).every(key => Object.is(this.view[key], patch[key]))) return
    this.view = { ...this.view, ...patch }
    this.onView(this.view)
  }
}
