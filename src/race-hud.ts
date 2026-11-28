import { Minimap } from './minimap'
import type { RaceState } from './race'
import { tracks } from './route'
import { isDrivingPhase } from './simulation'
import { digits, element, icons } from './ui'

function formatTime(seconds: number) {
  const ms = Math.floor(seconds * 1000)
  return `${digits(Math.floor(ms / 60000))}:${digits(Math.floor(ms / 1000) % 60)}.${digits(ms % 1000, 3)}`
}

export class RaceHud {
  readonly stage = document.querySelector<HTMLElement>('.stage')!
  readonly cards = [...document.querySelectorAll<HTMLButtonElement>('.track-card')]
  readonly pause = element<HTMLButtonElement>('pause')
  readonly continue = element<HTMLButtonElement>('continue')
  readonly back = element<HTMLButtonElement>('return')
  readonly rotationPrompt = element('rotate-phone')

  private readonly lanExit = element('lan-exit')
  private readonly lanFullscreen = element('lan-fullscreen')
  private readonly overlay = element('overlay')
  private readonly overlayTitle = element('overlay-title')
  private readonly overlayLabel = element('overlay-label')
  private readonly overlayDetail = element('overlay-detail')
  private readonly riderCount = element('rider-count')
  private readonly speedBars = [...element('speed-bars').children]
  private readonly minimap = new Minimap(element<HTMLCanvasElement>('map'))
  private readonly metrics = {
    position: element('position'),
    lap: element('lap'),
    time: element('time'),
    speed: element('speed'),
    count: element('countdown'),
  }

  showTrack(index: number) {
    const track = tracks[index]
    const [first, second] = track.name.split(' ')
    element('track-type').textContent = track.location
    element('track-name').innerHTML = `${first}<br><em>${second}</em>`
    this.stage.dataset.track = track.id
    this.cards.forEach((card, i) => card.setAttribute('aria-pressed', String(i === index)))
  }

  showLandscapePrompt(visible: boolean) {
    this.rotationPrompt.hidden = !visible
    this.stage.toggleAttribute('data-rotate', visible)
  }

  showPhase(state: RaceState, trackIndex: number, online: boolean) {
    this.stage.dataset.phase = state.phase
    const finished = state.phase === 'finished'
    this.overlay.hidden = state.phase !== 'paused' && !finished
    if (this.overlay.hidden) return

    this.overlayLabel.textContent = finished ? 'Ziel erreicht' : 'Rennen pausiert'
    this.overlayDetail.textContent = finished ? `${tracks[trackIndex].name} · ${formatTime(state.time)}` : ''
    const action = online ? 'Zur LAN-Lobby' : finished ? 'Nochmal fahren' : 'Weiterfahren'
    this.continue.innerHTML = icons.play + action
    this.back.textContent = online ? 'LAN-Spiel verlassen' : 'Zur Streckenauswahl'
  }

  draw(state: RaceState, online: boolean) {
    const { phase } = state
    const active = isDrivingPhase(phase)
    this.pause.hidden = online || !active
    this.lanExit.hidden = !online || !active
    this.stage.toggleAttribute('data-lan-driving', online && active)
    this.lanFullscreen.hidden = this.lanExit.hidden || !document.fullscreenEnabled
    this.cards.forEach(card => { card.disabled = online || (phase !== 'ready' && phase !== 'finished') })

    const riderCount = state.riders.filter(rider => rider.active).length
    if (phase === 'finished') {
      this.overlayTitle.textContent = state.position === 1 ? 'Gewonnen!' : `Platz ${state.position} von ${riderCount}`
    } else if (phase === 'paused') {
      this.overlayTitle.textContent = 'Pause'
    }
    this.riderCount.textContent = ` / ${digits(riderCount)}`
    const values = {
      position: digits(state.position),
      lap: digits(state.lap),
      time: formatTime(state.time),
      speed: digits(state.speed, 3),
      count: state.count,
    }
    for (const key of Object.keys(values) as (keyof typeof values)[]) {
      if (this.metrics[key].textContent !== values[key]) this.metrics[key].textContent = values[key]
    }
    const bars = Math.ceil(state.speed / 274 * this.speedBars.length)
    this.speedBars.forEach((bar, i) => bar.classList.toggle('lit', i < bars))
    this.minimap.draw(state)
  }
}
