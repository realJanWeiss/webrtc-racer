import './style.css'
import { colors, getRouteDistance, laps, Race } from './race'
import type { RaceState } from './race'
import { tracks } from './tracks'

const icons = {
  keyboard: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 12h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4m0 1c5-5 9 4 14-1v11c-5 5-9-4-14 1"/><path d="M6 5v5l4-1V4m0 5 4 2v5m0-5 5-2"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 12 7-12 7Z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14m6-14v14"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l3 2M10 2h4m4 4 2-2"/></svg>',
  riders: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-16a3 3 0 0 1 0 6m1 4a4 4 0 0 1 3 4v2"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12m0-12L6 18"/></svg>',
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand" aria-label="Apex Moto">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <span>APEX<span class="brand-accent">MOTO</span><small>ARCADE RACING</small></span>
      </div>
      <button type="button" class="outline-button" id="help">${icons.keyboard}<span>Steuerung</span></button>
    </div>
  </header>
  <main>
    <section class="stage" aria-label="Motorradrennen" data-phase="ready">
      <canvas id="world" aria-label="3D-Ansicht des Rennens"></canvas>
      <div class="screen-shade"></div>
      <div class="hud">
        <div class="race-stats">
          <div class="stat"><span>POSITION</span><div><strong id="position">03</strong><small> / 04</small></div></div>
          <div class="stat"><span>RUNDE</span><div><strong id="lap">01</strong><small> / 03</small></div></div>
        </div>
        <div class="map-box">
          <canvas id="map" width="222" height="144" aria-label="Streckenkarte"></canvas>
          <div class="timer">${icons.clock}<span id="time">00:00.000</span></div>
        </div>
      </div>
      <div class="intro">
        <div class="track-type"><span></span><span id="track-type"></span></div>
        <h1 id="track-name"></h1>
        <div class="race-meta"><span>${icons.flag} ${laps} Runden</span><span>${icons.riders} 3 Gegner</span></div>
        <button class="primary-button" type="button" id="start">${icons.play} Rennen starten</button>
        <p id="error" role="alert" hidden>Die 3D-Ansicht benötigt WebGL 2. Aktiviere die Hardwarebeschleunigung oder öffne das Spiel in einem anderen Browser.</p>
      </div>
      <div class="speedometer" aria-label="Geschwindigkeit">
        <div class="speed-number"><span id="speed">000</span><small>KM/H</small></div>
        <div class="speed-bars" id="speed-bars" aria-hidden="true">${'<i></i>'.repeat(14)}</div>
      </div>
      <button type="button" id="pause" class="stage-pause outline-button" aria-label="Rennen pausieren" hidden>${icons.pause}</button>
      <div id="countdown" class="countdown" role="status"></div>
      <div id="overlay" class="overlay" hidden>
        <div class="overlay-panel">
          <div id="overlay-label" class="track-type"></div>
          <h2 id="overlay-title"></h2>
          <p id="overlay-detail"></p>
          <button type="button" class="primary-button" id="continue"></button>
          <button type="button" class="plain-button" id="return">Zur Streckenauswahl</button>
        </div>
      </div>
      <div class="touch-controls" role="group" aria-label="Touch-Steuerung">
        <div id="steering-stick" class="steering-stick" role="group" aria-label="Analoger Lenkjoystick für die linke Hand">
          <span class="stick-track" aria-hidden="true"></span>
          <span class="stick-thumb" aria-hidden="true"></span>
        </div>
        <div id="pedals" class="touch-pad" role="group" aria-label="Gas und Bremse für die rechte Hand">
          <button type="button" tabindex="-1" data-key="ArrowDown" aria-label="Bremsen">Bremse</button>
          <button type="button" tabindex="-1" data-key="ArrowUp" aria-label="Gas geben">Gas</button>
        </div>
      </div>
      <div id="rotate-phone" class="overlay rotate-phone" role="status" hidden>
        <div class="overlay-panel">
          <h2>Dreh dein Handy</h2>
          <p>Halte dein Gerät im Querformat, um zu fahren.</p>
        </div>
      </div>
    </section>
    <section class="selection" aria-labelledby="selection-title">
      <h2 id="selection-title">${icons.flag} Strecke wählen</h2>
      <div class="track-grid">
        ${tracks.map((track, i) => `
          <button class="track-card" type="button" data-track="${i}" aria-pressed="${i === 0}">
            <div class="track-thumb"></div>
            <div class="track-card-copy"><span>${track.location}</span><strong>${track.name}</strong><small>${track.subtitle}</small></div>
            <span class="track-radio">${icons.check}</span>
          </button>`).join('')}
      </div>
    </section>
    <footer class="keybar" aria-label="Tastaturbelegung">
      <span><kbd>↑</kbd> Gas</span>
      <span><kbd>↓</kbd> Bremse</span>
      <span><kbd>←</kbd><kbd>→</kbd> Lenken</span>
      <span><kbd>Esc</kbd> Pause</span>
    </footer>
  </main>
  <dialog id="controls-dialog" aria-labelledby="controls-title">
    <div class="dialog-heading"><h2 id="controls-title">Steuerung</h2><button class="outline-button" id="close-help" type="button" aria-label="Schließen">${icons.close}</button></div>
    <p class="touch-help">Zieh den Joystick mit dem linken Daumen nach links oder rechts. Je weiter du ihn aus der Mitte ziehst, desto stärker lenkst du ein. Halte mit dem rechten Daumen Gas oder Bremse gedrückt. Tippe oben auf die Pausentaste, um das Rennen anzuhalten.</p>
    <dl>
      <div><dt>Gas geben</dt><dd><kbd>↑</kbd></dd></div>
      <div><dt>Bremsen</dt><dd><kbd>↓</kbd></dd></div>
      <div><dt>Lenken</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
      <div><dt>Pause</dt><dd><kbd>Esc</kbd></dd></div>
    </dl>
    <p class="control-tip">Lenke in die Kurve ein und bremse vor engen Kurven.</p>
  </dialog>
`

const element = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as E
const stage = document.querySelector<HTMLElement>('.stage')!
const dialog = element<HTMLDialogElement>('controls-dialog')
const cards = [...document.querySelectorAll<HTMLButtonElement>('.track-card')]
const map = element<HTMLCanvasElement>('map')
const ctx = map.getContext('2d')!
const metrics = {
  position: element('position'),
  lap: element('lap'),
  time: element('time'),
  speed: element('speed'),
  count: element('countdown'),
}
const pauseButton = element<HTMLButtonElement>('pause')
const startButton = element<HTMLButtonElement>('start')
const overlay = element('overlay')
const rotationPrompt = element('rotate-phone')
const continueButton = element<HTMLButtonElement>('continue')
const speedBars = [...element('speed-bars').children]
const steeringStick = element('steering-stick')
const stickThumb = steeringStick.querySelector<HTMLElement>('.stick-thumb')!
const pedals = element('pedals')
const pedalButtons = [...pedals.querySelectorAll<HTMLButtonElement>('button')]
const pedalPointers = new Map<number, string | undefined>()
let steeringPointer: number | undefined
const touchDevice = matchMedia('(any-pointer: coarse)')
const touchPortrait = matchMedia('(any-pointer: coarse) and (orientation: portrait)')
let selected = 0
let phase: RaceState['phase'] = 'ready'
let race: Race | undefined
let mapShape: Path2D
let mapRoute: RaceState['route'] | undefined
let project: (x: number, z: number) => [number, number]

const digits = (number: number, length = 2) => String(number).padStart(length, '0')

function formatTime(seconds: number) {
  const ms = Math.floor(seconds * 1000)
  return `${digits(Math.floor(ms / 60000))}:${digits(Math.floor(ms / 1000) % 60)}.${digits(ms % 1000, 3)}`
}

function drawMap({ route, riders }: RaceState) {
  if (route !== mapRoute) {
    mapRoute = route
    const xs = route.points.map(point => point.x)
    const zs = route.points.map(point => point.z)
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2
    const centerZ = (Math.min(...zs) + Math.max(...zs)) / 2
    const scale = Math.min((map.width - 32) / (Math.max(...zs) - Math.min(...zs)), (map.height - 28) / (Math.max(...xs) - Math.min(...xs)))
    project = (x, z) => [map.width / 2 + (z - centerZ) * scale, map.height / 2 - (x - centerX) * scale]
    mapShape = new Path2D()
    route.points.forEach((point, i) => {
      const coords = project(point.x, point.z)
      if (i === 0) mapShape.moveTo(...coords)
      else mapShape.lineTo(...coords)
    })
    mapShape.closePath()
  }
  ctx.clearRect(0, 0, map.width, map.height)
  ctx.strokeStyle = '#4c6888'
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.stroke(mapShape)
  const { point } = route.frame(getRouteDistance(0))
  const [startX, startY] = project(point.x, point.z)
  ctx.fillStyle = '#e4e9f9'
  ctx.fillRect(startX - 1.4, startY - 5.5, 2.8, 11)
  for (let i = riders.length - 1; i >= 0; i--) {
    const rider = riders[i]
    const { point } = route.frame(getRouteDistance(rider.distance), rider.lateral * 2)
    ctx.beginPath()
    ctx.arc(...project(point.x, point.z), i === 0 ? 5.4 : 3.7, 0, Math.PI * 2)
    ctx.fillStyle = colors[i]
    ctx.fill()
    if (i === 0) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1.6
      ctx.stroke()
    }
  }
}

function renderState(state: RaceState) {
  const previous = phase
  phase = state.phase
  const wasWaitingForLandscape = !rotationPrompt.hidden
  if (wasWaitingForLandscape !== state.waitingForLandscape) {
    rotationPrompt.hidden = !state.waitingForLandscape
    stage.toggleAttribute('data-rotate', state.waitingForLandscape)
    if (state.waitingForLandscape) resetTouchControls()
    else if (phase === 'countdown' || phase === 'racing') focusStage()
  }
  if (stage.dataset.phase !== phase) {
    if (phase !== 'countdown' && phase !== 'racing') resetTouchControls()
    stage.dataset.phase = phase
    pauseButton.hidden = phase !== 'racing' && phase !== 'countdown'
    overlay.hidden = phase !== 'paused' && phase !== 'finished'
    cards.forEach(card => { card.disabled = phase !== 'ready' && phase !== 'finished' })
    if (phase === 'paused' || phase === 'finished') {
      const finished = phase === 'finished'
      if (finished) exitRaceFullscreen()
      element('overlay-label').textContent = finished ? 'Ziel erreicht' : 'Rennen pausiert'
      element('overlay-title').textContent = finished ? (state.position === 1 ? 'Gewonnen!' : `Platz ${state.position} von 4`) : 'Pause'
      element('overlay-detail').textContent = finished ? `${tracks[selected].name} · ${formatTime(state.time)}` : ''
      continueButton.innerHTML = icons.play + (finished ? 'Nochmal fahren' : 'Weiterfahren')
      if (!dialog.open && document.hasFocus()) continueButton.focus({ preventScroll: true })
    }
    if (previous === 'countdown' && phase === 'racing') stage.focus({ preventScroll: true })
  }
  const values = {
    position: digits(state.position),
    lap: digits(state.lap),
    time: formatTime(state.time),
    speed: digits(state.speed, 3),
    count: state.count,
  }
  for (const key of Object.keys(values) as (keyof typeof values)[]) {
    if (metrics[key].textContent !== values[key]) metrics[key].textContent = values[key]
  }
  const bars = Math.ceil(state.speed / 274 * speedBars.length)
  speedBars.forEach((bar, i) => bar.classList.toggle('lit', i < bars))
  drawMap(state)
}

function select(index: number) {
  selected = index
  const track = tracks[index]
  element('track-type').textContent = track.location
  const [first, second] = track.name.split(' ')
  element('track-name').innerHTML = `${first}<br><em>${second}</em>`
  stage.dataset.track = track.id
  cards.forEach((card, i) => card.setAttribute('aria-pressed', String(i === index)))
  race?.select(index)
}

function start() {
  if (!race) return
  race.start(touchPortrait.matches)
  enterRaceFullscreen()
  focusStage()
}

function enterRaceFullscreen() {
  if (document.fullscreenEnabled && !document.fullscreenElement) {
    void stage.requestFullscreen().catch(() => {})
  }
}

function exitRaceFullscreen() {
  if (document.fullscreenElement === stage) {
    return document.exitFullscreen().catch(() => {})
  }
}

function focusStage() {
  stage.focus({ preventScroll: true })
  if (touchDevice.matches && document.fullscreenElement !== stage) scrollStageIntoView()
}

function scrollStageIntoView() {
  const { top, bottom } = stage.getBoundingClientRect()
  const viewport = window.visualViewport
  const visibleTop = viewport?.offsetTop ?? 0
  const visibleBottom = visibleTop + (viewport?.height ?? window.innerHeight)
  if (top < visibleTop || bottom > visibleBottom) stage.scrollIntoView({ block: 'nearest' })
}

stage.tabIndex = -1
select(0)
try {
  race = new Race(element<HTMLCanvasElement>('world'), renderState)
  race.thumbnails().forEach((thumbnail, i) => {
    cards[i].querySelector<HTMLElement>('.track-thumb')!.style.backgroundImage = `url("${thumbnail}")`
  })
  race.run()
} catch (error) {
  console.error(error)
  element('error').hidden = false
  startButton.disabled = true
}

cards.forEach((card, index) => card.addEventListener('click', () => select(index)))
touchPortrait.addEventListener('change', event => race?.setPortrait(event.matches))
startButton.addEventListener('click', start)
pauseButton.addEventListener('click', () => race?.togglePause())
continueButton.addEventListener('click', () => {
  if (phase === 'finished') start()
  else {
    race?.togglePause()
    enterRaceFullscreen()
    focusStage()
  }
})
element('return').addEventListener('click', async () => {
  select(selected)
  await exitRaceFullscreen()
  cards[selected].focus({ preventScroll: true })
})
element('help').addEventListener('click', () => {
  dialog.showModal()
  race?.blur()
})
element('close-help').addEventListener('click', () => dialog.close())
dialog.addEventListener('close', () => {
  if (phase === 'paused') continueButton.focus({ preventScroll: true })
})

const keys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
window.addEventListener('keydown', event => {
  if (dialog.open || !rotationPrompt.hidden) return
  if (event.key === 'Escape' && !event.repeat && ['countdown', 'racing', 'paused'].includes(phase)) {
    event.preventDefault()
    race?.togglePause()
    if (phase !== 'paused') focusStage()
  }
  if (!keys.has(event.key) || !['countdown', 'racing'].includes(phase)) return
  event.preventDefault()
  race?.input.add(event.key)
})
window.addEventListener('keyup', event => race?.input.delete(event.key))
window.addEventListener('blur', () => race?.blur())
stage.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement !== stage) race?.blur()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) race?.blur()
})

function canStartTouch(event: PointerEvent) {
  return event.button === 0 && !dialog.open && rotationPrompt.hidden && (phase === 'countdown' || phase === 'racing')
}

function moveSteering(clientX: number) {
  const { left, width } = steeringStick.getBoundingClientRect()
  const travel = (width - stickThumb.offsetWidth) / 2 - 8
  const axis = Math.max(-1, Math.min(1, (clientX - left - width / 2) / travel))
  const deadZone = 0.12
  const strength = Math.max(0, (Math.abs(axis) - deadZone) / (1 - deadZone))
  if (race) race.touchSteering = Math.sign(axis) * strength
  steeringStick.style.setProperty('--stick-offset', `${axis * travel}px`)
}

function resetSteering() {
  steeringPointer = undefined
  if (race) race.touchSteering = 0
  steeringStick.classList.remove('held')
  steeringStick.style.removeProperty('--stick-offset')
}

function resetTouchControls() {
  resetSteering()
  pedalPointers.clear()
  updatePedals()
}

steeringStick.addEventListener('pointerdown', event => {
  if (!canStartTouch(event) || steeringPointer !== undefined) return
  event.preventDefault()
  steeringStick.setPointerCapture(event.pointerId)
  steeringPointer = event.pointerId
  steeringStick.classList.add('held')
  moveSteering(event.clientX)
})
steeringStick.addEventListener('pointermove', event => {
  if (event.pointerId === steeringPointer) moveSteering(event.clientX)
})
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  steeringStick.addEventListener(type, event => {
    if (event.pointerId === steeringPointer) resetSteering()
  })
}
steeringStick.addEventListener('contextmenu', event => event.preventDefault())

function updatePedals() {
  const pressed = new Set(pedalPointers.values())
  for (const button of pedalButtons) {
    const key = button.dataset.key!
    const held = pressed.has(key)
    button.classList.toggle('held', held)
    if (held) race?.touchInput.add(key)
    else race?.touchInput.delete(key)
  }
}

pedals.addEventListener('pointerdown', event => {
  if (!canStartTouch(event)) return
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-key]')
  if (!button) return
  event.preventDefault()
  pedals.setPointerCapture(event.pointerId)
  pedalPointers.set(event.pointerId, button.dataset.key)
  updatePedals()
})
pedals.addEventListener('pointermove', event => {
  if (!pedalPointers.has(event.pointerId)) return
  const button = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('[data-key]')
  const key = button && pedals.contains(button) ? button.dataset.key : undefined
  if (key === pedalPointers.get(event.pointerId)) return
  pedalPointers.set(event.pointerId, key)
  updatePedals()
})
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  pedals.addEventListener(type, event => {
    if (pedalPointers.delete(event.pointerId)) updatePedals()
  })
}
pedals.addEventListener('contextmenu', event => event.preventDefault())
