import './style.css'
import { Race } from './race'
import type { RaceState } from './race'
import { LanPairing, pairingMarkup } from './lan-pairing'
import { invitePrefix } from './lan-peer'
import { minimumPlayers } from './lan-protocol'
import type { ClientMessage, Lobby, ServerMessage } from './lan-protocol'
import { getRouteDistance, tracks } from './route'
import { colors, idleControls, isDrivingPhase, laps } from './simulation'

const digits = (number: number, length = 2) => String(number).padStart(length, '0')

const icons = {
  keyboard: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 12h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4m0 1c5-5 9 4 14-1v11c-5 5-9-4-14 1"/><path d="M6 5v5l4-1V4m0 5 4 2v5m0-5 5-2"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 12 7-12 7Z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14m6-14v14"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l3 2M10 2h4m4 4 2-2"/></svg>',
  riders: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-16a3 3 0 0 1 0 6m1 4a4 4 0 0 1 3 4v2"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12m0-12L6 18"/></svg>',
  fullscreen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>',
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="topbar">
    <div class="topbar-inner">
      <img class="brand" src="${import.meta.env.BASE_URL}webrtc-racer.svg" width="246" height="44" alt="WebRTC racer" />
      <button type="button" class="outline-button" id="help">${icons.keyboard}<span>Steuerung</span></button>
    </div>
  </header>
  <main>
    <section class="stage" aria-label="Motorradrennen" data-phase="ready">
      <canvas id="world" aria-label="3D-Ansicht des Rennens"></canvas>
      <div class="screen-shade"></div>
      <div class="hud">
        <div class="race-stats">
          <div class="stat"><span>POSITION</span><div><strong id="position">03</strong><small id="rider-count"> / ${digits(colors.length)}</small></div></div>
          <div class="stat"><span>RUNDE</span><div><strong id="lap">01</strong><small> / ${digits(laps)}</small></div></div>
        </div>
        <div class="map-box">
          <canvas id="map" width="222" height="144" aria-label="Streckenkarte"></canvas>
          <div class="timer">${icons.clock}<span id="time">00:00.000</span></div>
        </div>
      </div>
      <div class="intro">
        <div class="track-type"><span></span><span id="track-type"></span></div>
        <h1 id="track-name"></h1>
        <div class="race-meta"><span>${icons.flag} ${laps} Runden</span><span>${icons.riders} ${colors.length - 1} Gegner</span></div>
        <div class="race-actions">
          <button class="primary-button" type="button" id="start">${icons.play} Einzelrennen</button>
          <button class="outline-button" type="button" id="lan">${icons.riders} LAN-Multiplayer</button>
        </div>
        <p id="error" role="alert" hidden>Die 3D-Ansicht benötigt WebGL 2. Aktiviere die Hardwarebeschleunigung oder öffne das Spiel in einem anderen Browser.</p>
      </div>
      <div class="speedometer" aria-label="Geschwindigkeit">
        <div class="speed-number"><span id="speed">000</span><small>KM/H</small></div>
        <div class="speed-bars" id="speed-bars" aria-hidden="true">${'<i></i>'.repeat(14)}</div>
      </div>
      <div class="stage-actions">
        <button type="button" id="pause" class="outline-button" aria-label="Rennen pausieren" hidden>${icons.pause}</button>
        <button type="button" id="lan-fullscreen" class="outline-button" aria-label="Vollbild starten" title="Vollbild starten" hidden>${icons.fullscreen}</button>
        <button type="button" id="lan-exit" class="outline-button" aria-label="LAN-Rennen verlassen" title="LAN-Rennen verlassen" hidden>${icons.close}</button>
      </div>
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
          <button class="outline-button" type="button" id="rotate-fullscreen" hidden>Querformat im Vollbild öffnen</button>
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
  <dialog id="lan-dialog" aria-labelledby="lan-title">
    <div class="lan-nav">
      <button type="button" id="pair-cancel" hidden><span aria-hidden="true">←</span> Zur Lobby</button>
      <button type="button" id="lan-leave">Schließen <span aria-hidden="true">×</span></button>
    </div>
    <div class="lan-dialog-body">
      <p class="pair-step" id="pair-step"></p>
      <div class="dialog-heading"><h2 id="lan-title">LAN-Multiplayer</h2></div>
      <p id="lan-status" role="status"></p>
      <ul id="lan-roster" aria-label="Verbundene Fahrer" hidden></ul>
      ${pairingMarkup}
      <label id="lan-track-label" hidden>Strecke
        <select id="lan-track">${tracks.map((track, i) => `<option value="${i}">${track.name}</option>`).join('')}</select>
      </label>
      <div class="race-actions">
        <button class="primary-button" type="button" id="lan-start" hidden>${icons.play} Rennen starten</button>
      </div>
    </div>
  </dialog>
  <dialog id="controls-dialog" aria-labelledby="controls-title">
    <div class="dialog-heading"><h2 id="controls-title">Steuerung</h2><button class="outline-button" id="close-help" type="button" aria-label="Schließen">${icons.close}</button></div>
    <p class="touch-help">Setze den linken Daumen auf das Lenkfeld. Schiebe ihn vom Aufsetzpunkt aus nach links oder rechts. Kleine Bewegungen lenken leicht ein. Lass los, um die Lenkung zu zentrieren. Halte mit dem rechten Daumen Gas oder Bremse gedrückt. Tippe oben auf die Pausentaste, um das Rennen anzuhalten.</p>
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
const lanButton = element<HTMLButtonElement>('lan')
const lanDialog = element<HTMLDialogElement>('lan-dialog')
const lanStatus = element('lan-status')
const lanTrack = element<HTMLSelectElement>('lan-track')
const lanStart = element<HTMLButtonElement>('lan-start')
const lanLeave = element<HTMLButtonElement>('lan-leave')
const lanExit = element<HTMLButtonElement>('lan-exit')
const lanFullscreen = element<HTMLButtonElement>('lan-fullscreen')
const overlay = element('overlay')
const rotationPrompt = element('rotate-phone')
const rotateFullscreen = element<HTMLButtonElement>('rotate-fullscreen')
const continueButton = element<HTMLButtonElement>('continue')
const speedBars = [...element('speed-bars').children]
const steeringStick = element('steering-stick')
let steeringOrigin = 0
const stickTravel = 28
const pedals = element('pedals')
const pedalButtons = [...pedals.querySelectorAll<HTMLButtonElement>('button')]
const pedalPointers = new Map<number, string | undefined>()
let steeringPointer: number | undefined
const touchDevice = matchMedia('(any-pointer: coarse)')
const touchPortrait = matchMedia('(any-pointer: coarse) and (orientation: portrait)')
let selected = 0
let phase: RaceState['phase'] = 'ready'
let race: Race | undefined
const pairing = new LanPairing(receiveLan, reason => {
  leaveLan()
  openLan()
  lanStatus.textContent = reason
})
let lobby: Lobby | undefined
let mobileInvitation: string | undefined
let guestFullscreenPending = false
let onlineRace: number | undefined
let mapShape: Path2D
let mapRoute: RaceState['route'] | undefined
let project: (x: number, z: number) => [number, number]

function formatTime(seconds: number) {
  const ms = Math.floor(seconds * 1000)
  return `${digits(Math.floor(ms / 60000))}:${digits(Math.floor(ms / 1000) % 60)}.${digits(ms % 1000, 3)}`
}

function drawMap({ route, riders, slot }: RaceState) {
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
    if (!rider.active) continue
    const { point } = route.frame(getRouteDistance(rider.distance), rider.lateral * 2)
    ctx.beginPath()
    ctx.arc(...project(point.x, point.z), i === slot ? 5.4 : 3.7, 0, Math.PI * 2)
    ctx.fillStyle = colors[i]
    ctx.fill()
    if (i === slot) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1.6
      ctx.stroke()
    }
  }
}

function renderState(state: RaceState) {
  const previous = phase
  phase = state.phase
  const online = onlineRace !== undefined
  const active = isDrivingPhase(phase)
  const riderCount = state.riders.filter(rider => rider.active).length
  pauseButton.hidden = online || !active
  lanExit.hidden = !online || !active
  stage.toggleAttribute('data-lan-driving', online && active)
  lanFullscreen.hidden = lanExit.hidden || !document.fullscreenEnabled
  cards.forEach(card => { card.disabled = online || (phase !== 'ready' && phase !== 'finished') })
  const wasWaitingForLandscape = !rotationPrompt.hidden
  if (wasWaitingForLandscape !== state.waitingForLandscape) {
    rotationPrompt.hidden = !state.waitingForLandscape
    stage.toggleAttribute('data-rotate', state.waitingForLandscape)
    if (state.waitingForLandscape) resetTouchControls()
    else if (active) focusStage()
  }
  if (stage.dataset.phase !== phase) {
    if (!active) resetTouchControls()
    stage.dataset.phase = phase
    overlay.hidden = phase !== 'paused' && phase !== 'finished'
    if (phase === 'paused' || phase === 'finished') {
      const finished = phase === 'finished'
      // A mobile guest can receive a rematch without another local start gesture.
      const keepGuestDisplay = online && touchDevice.matches && lobby?.slot !== lobby?.host
      if (finished && !keepGuestDisplay) exitRaceFullscreen()
      element('overlay-label').textContent = finished ? 'Ziel erreicht' : 'Rennen pausiert'
      element('overlay-detail').textContent = finished ? `${tracks[selected].name} · ${formatTime(state.time)}` : ''
      continueButton.innerHTML = icons.play + (online ? 'Zur LAN-Lobby' : finished ? 'Nochmal fahren' : 'Weiterfahren')
      element('return').textContent = online ? 'LAN-Spiel verlassen' : 'Zur Streckenauswahl'
      if (!dialog.open && document.hasFocus()) continueButton.focus({ preventScroll: true })
    }
    if (previous === 'countdown' && phase === 'racing') stage.focus({ preventScroll: true })
  }
  if (phase === 'finished') {
    element('overlay-title').textContent = state.position === 1 ? 'Gewonnen!' : `Platz ${state.position} von ${riderCount}`
  } else if (phase === 'paused') element('overlay-title').textContent = 'Pause'
  element('rider-count').textContent = ` / ${digits(riderCount)}`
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

function showTrack(index: number) {
  selected = index
  const track = tracks[index]
  element('track-type').textContent = track.location
  const [first, second] = track.name.split(' ')
  element('track-name').innerHTML = `${first}<br><em>${second}</em>`
  stage.dataset.track = track.id
  cards.forEach((card, i) => card.setAttribute('aria-pressed', String(i === index)))
}

function select(index: number) {
  showTrack(index)
  race?.select(index)
}

function sendLan(message: ClientMessage) {
  pairing.send(message)
}

function refreshLobby() {
  if (!lobby) return
  pairing.lobby(lobby)
  const isHost = lobby.slot === lobby.host
  const canStart = lobby.phase === 'ready' || lobby.phase === 'finished'
  const playerCount = lobby.players.length
  const roster = element('lan-roster')
  roster.hidden = false
  const { host, slot: ownSlot } = lobby
  roster.replaceChildren(...lobby.players.map(slot => {
    const rider = document.createElement('li')
    rider.style.setProperty('--rider-color', colors[slot])
    const role = slot === host ? 'Gastgeber' : `Fahrer ${slot + 1}`
    rider.textContent = slot === ownSlot ? `${role} (du)` : role
    return rider
  }))
  lanStart.hidden = !canStart || !isHost || playerCount < minimumPlayers
  element('lan-track-label').hidden = lanStart.hidden
  lanStart.disabled = playerCount < minimumPlayers
  const message = !canStart ? 'Das Rennen läuft noch.'
    : playerCount < minimumPlayers ? 'Lade jemanden ein, um zu starten.'
    : isHost ? 'Wähle die Strecke und starte das Rennen.' : 'Du bist verbunden. Der Gastgeber startet das Rennen.'
  lanStatus.textContent = `${playerCount} von ${colors.length} Fahrerplätzen belegt. ${message}`
}

function leaveLan() {
  mobileInvitation = undefined
  element('pair-host').hidden = false
  guestFullscreenPending = false
  pairing.close()
  lobby = undefined
  lanDialog.close()
  if (onlineRace !== undefined) {
    onlineRace = undefined
    resetTouchControls()
    select(selected)
  }
  return exitRaceFullscreen()
}

function openLan() {
  if (!race) return
  race.setPortrait(touchPortrait.matches)
  lanTrack.value = String(selected)
  lanStart.hidden = true
  element('lan-roster').hidden = true
  element('lan-track-label').hidden = true
  lanStatus.textContent = 'Spielt mit 2–4 Fahrern im selben WLAN oder LAN.'
  if (!lanDialog.open) lanDialog.showModal()
  const supported = window.isSecureContext && typeof RTCPeerConnection !== 'undefined' &&
    typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined'
  element('lan-pairing').hidden = !supported
  if (!supported) lanStatus.textContent = 'Öffne das Spiel über HTTPS oder localhost in einem Browser mit WebRTC-Unterstützung.'
  return supported
}

function receiveLan(message: ServerMessage) {
  if (message.type === 'lobby') {
    lobby = message
    refreshLobby()
  } else if (message.type === 'snapshot' && lobby && race) {
    if (onlineRace !== undefined && message.race < onlineRace) return
    const starting = onlineRace !== message.race
    if (starting) {
      guestFullscreenPending = touchDevice.matches && lobby.slot !== lobby.host && !document.fullscreenElement
      onlineRace = message.race
      blurRace()
      showTrack(message.track)
      lanDialog.close()
    }
    race.applySnapshot(message, lobby.slot)
    if (starting) focusStage()
  }
}

async function start() {
  if (!race || startButton.disabled) return
  startButton.disabled = true
  race.unlockAudio()
  await enterRaceFullscreen()
  startButton.disabled = false
  race.start(touchPortrait.matches)
  focusStage()
}

const orientation = screen.orientation as (ScreenOrientation & {
  lock?: (mode: 'landscape') => Promise<void>
}) | undefined
const canLockLandscape = touchDevice.matches && typeof orientation?.lock === 'function'
let landscapeRequested = false

async function enterRaceFullscreen(target = stage) {
  if (document.fullscreenEnabled && !document.fullscreenElement) {
    try {
      await target.requestFullscreen()
      if (target === document.documentElement && lanDialog.open) {
        lanDialog.close()
        lanDialog.showModal()
      }
    } catch {
      // Orientation locking can also work in an installed app without fullscreen.
    }
  }
  if (canLockLandscape) {
    landscapeRequested = true
    void orientation?.lock?.('landscape').catch(() => {})
  }
}

function exitRaceFullscreen() {
  if (landscapeRequested) {
    try {
      orientation?.unlock()
    } catch {
      // Some browsers expose the API but reject orientation changes.
    }
    landscapeRequested = false
  }
  if (document.fullscreenElement === stage || document.fullscreenElement === document.documentElement) {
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
  lanButton.disabled = true
}

cards.forEach((card, index) => card.addEventListener('click', () => select(index)))
touchPortrait.addEventListener('change', event => race?.setPortrait(event.matches))
startButton.addEventListener('click', start)
lanButton.addEventListener('click', () => {
  race?.unlockAudio()
  openLan()
})
if (location.hash.startsWith(invitePrefix) && openLan()) {
  const invitation = location.href
  history.replaceState(history.state, '', location.pathname + location.search)
  if (touchDevice.matches) {
    mobileInvitation = invitation
    element('pair-host').hidden = true
    lanStatus.textContent = 'Tippe auf „Spiel beitreten“, um die Einladung anzunehmen.'
  } else void pairing.join(invitation)
}
function enterGuestFullscreen() {
  // Keep the lobby dialog and its sibling race stage in the fullscreen tree.
  if (touchDevice.matches) return enterRaceFullscreen(document.documentElement)
}

element('pair-join').addEventListener('click', async () => {
  race?.unlockAudio()
  await enterGuestFullscreen()
  if (mobileInvitation) {
    void pairing.join(mobileInvitation)
    mobileInvitation = undefined
  }
})
window.addEventListener('pagehide', leaveLan)
lanStart.addEventListener('click', async () => {
  if (!lobby || lanStart.disabled) return
  lanStart.disabled = true
  await enterRaceFullscreen()
  if (!lobby || !lanDialog.open) return
  sendLan({ type: 'start', track: Number(lanTrack.value) })
})
lanLeave.addEventListener('click', leaveLan)
lanExit.addEventListener('click', leaveLan)
lanFullscreen.addEventListener('click', () => {
  enterRaceFullscreen()
  focusStage()
})
lanDialog.addEventListener('cancel', event => {
  event.preventDefault()
  leaveLan()
})
window.setInterval(() => {
  if (onlineRace === undefined || !race || !isDrivingPhase(phase)) return
  const controls = dialog.open || document.hidden || !document.hasFocus() ? idleControls : race.controls()
  sendLan({ type: 'input', controls })
}, 33)
pauseButton.addEventListener('click', () => race?.togglePause())
continueButton.addEventListener('click', () => {
  if (onlineRace !== undefined) {
    refreshLobby()
    if (lobby && lobby.slot !== lobby.host) enterGuestFullscreen()
    lanDialog.showModal()
  } else if (phase === 'finished') start()
  else {
    race?.togglePause()
    enterRaceFullscreen()
    focusStage()
  }
})
element('return').addEventListener('click', async () => {
  if (onlineRace === undefined) {
    select(selected)
    await exitRaceFullscreen()
  } else await leaveLan()
  cards[selected].focus({ preventScroll: true })
})
element('help').addEventListener('click', () => {
  dialog.showModal()
  blurRace()
})
element('close-help').addEventListener('click', () => dialog.close())
dialog.addEventListener('close', () => {
  if (phase === 'paused') continueButton.focus({ preventScroll: true })
})

const keys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
window.addEventListener('keydown', event => {
  if (dialog.open || lanDialog.open || !rotationPrompt.hidden) return
  if (onlineRace === undefined && event.key === 'Escape' && !event.repeat && (isDrivingPhase(phase) || phase === 'paused')) {
    event.preventDefault()
    race?.togglePause()
    if (phase !== 'paused') focusStage()
  }
  if (!keys.has(event.key) || !isDrivingPhase(phase)) return
  event.preventDefault()
  race?.input.add(event.key)
})
window.addEventListener('keyup', event => race?.input.delete(event.key))
window.addEventListener('blur', blurRace)
rotateFullscreen.hidden = !canLockLandscape || !document.fullscreenEnabled
rotateFullscreen.addEventListener('click', () => void enterRaceFullscreen())
document.addEventListener('fullscreenchange', () => {
  const fullscreen = document.fullscreenElement
  rotateFullscreen.hidden = !!fullscreen || !canLockLandscape || !document.fullscreenEnabled
  if (!fullscreen) blurRace()
})

// Retry on the next local gesture if the guest has left fullscreen since joining.
stage.addEventListener('pointerup', () => {
  if (!guestFullscreenPending) return
  guestFullscreenPending = false
  enterRaceFullscreen()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) blurRace()
})

function canStartTouch(event: PointerEvent) {
  return event.button === 0 && !dialog.open && rotationPrompt.hidden && isDrivingPhase(phase)
}

function moveSteering(clientX: number) {
  // Keep full lock at the thumb when it slides past the virtual stick's stop.
  const offset = Math.max(-stickTravel, Math.min(stickTravel, clientX - steeringOrigin))
  steeringOrigin = clientX - offset
  const axis = offset / stickTravel
  const strength = Math.max(0, (Math.abs(axis) * stickTravel - 2) / (stickTravel - 2))
  if (race) race.touchSteering = Math.sign(axis) * strength * (0.65 + 0.35 * strength)
  steeringStick.style.setProperty('--stick-offset', `${axis * stickTravel}px`)
}

function resetSteering() {
  steeringPointer = undefined
  if (race) race.touchSteering = 0
  steeringStick.classList.remove('held')
  steeringStick.style.removeProperty('--stick-offset')
}

function blurRace() {
  resetTouchControls()
  race?.blur()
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
  steeringOrigin = event.clientX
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
