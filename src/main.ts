import './style.css'
import { gameMarkup } from './game-markup'
import { LanSession } from './lan-session'
import { Race, type RaceState } from './race'
import { RaceDisplay } from './race-display'
import { RaceHud } from './race-hud'
import { idleControls, isDrivingPhase } from './simulation'
import { bindTouchControls } from './touch-controls'
import { element } from './ui'

element('app').innerHTML = gameMarkup

const help = element<HTMLDialogElement>('controls-dialog')
const startButton = element<HTMLButtonElement>('start')
const hud = new RaceHud()
const { stage } = hud
const display = new RaceDisplay(stage, element<HTMLButtonElement>('rotate-fullscreen'), blurRace)
const arrowKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
let selectedTrack = 0
let phase: RaceState['phase'] = 'ready'
let race: Race | undefined

const resetTouch = bindTouchControls(
  element('steering-stick'),
  element('pedals'),
  () => !help.open && hud.rotationPrompt.hidden && isDrivingPhase(phase),
  controls => race?.setTouchControls(controls),
)
const lan = new LanSession(stage, display, {
  prepareLobby: () => {
    if (!race) return
    race.setPortrait(display.portrait.matches)
    return selectedTrack
  },
  unlockAudio: () => race?.unlockAudio(),
  readControls: () => {
    if (!race || !isDrivingPhase(phase)) return
    return help.open || document.hidden || !document.hasFocus() ? idleControls : race.controls()
  },
  startRace: index => {
    blurRace()
    showTrack(index)
  },
  applySnapshot: (snapshot, slot) => race?.applySnapshot(snapshot, slot),
  leaveRace: () => {
    resetTouch()
    selectTrack(selectedTrack)
  },
})

function showTrack(index: number) {
  selectedTrack = index
  hud.showTrack(index)
}

function selectTrack(index: number) {
  showTrack(index)
  race?.select(index)
}

function blurRace() {
  resetTouch()
  race?.blur()
}

function renderState(state: RaceState) {
  const previous = phase
  phase = state.phase
  const active = isDrivingPhase(phase)
  if (hud.rotationPrompt.hidden === state.waitingForLandscape) {
    hud.showLandscapePrompt(state.waitingForLandscape)
    if (state.waitingForLandscape) resetTouch()
    else if (active) display.focus()
  }
  if (phase !== previous) {
    if (!active) resetTouch()
    hud.showPhase(state, selectedTrack, lan.inRace)
    // A mobile guest can receive a rematch without another local start gesture.
    if (phase === 'finished' && !lan.keepsFullscreen) void display.exit()
    if ((phase === 'paused' || phase === 'finished') && !help.open && document.hasFocus()) {
      hud.continue.focus({ preventScroll: true })
    }
    if (previous === 'countdown' && phase === 'racing') stage.focus({ preventScroll: true })
  }
  hud.draw(state, lan.inRace)
}

async function startSingleRace() {
  if (!race || startButton.disabled) return
  startButton.disabled = true
  race.unlockAudio()
  await display.enter()
  startButton.disabled = false
  race.start(display.portrait.matches)
  display.focus()
}

function initializeRace() {
  stage.tabIndex = -1
  selectTrack(0)
  try {
    race = new Race(element<HTMLCanvasElement>('world'), renderState)
    race.thumbnails().forEach((thumbnail, i) => {
      hud.cards[i].querySelector<HTMLElement>('.track-thumb')!.style.backgroundImage = `url("${thumbnail}")`
    })
    race.run()
  } catch (error) {
    console.error(error)
    element('error').hidden = false
    startButton.disabled = true
    element<HTMLButtonElement>('lan').disabled = true
  }
}

initializeRace()
lan.openInvitation()

hud.cards.forEach((card, index) => card.addEventListener('click', () => selectTrack(index)))
display.portrait.addEventListener('change', event => race?.setPortrait(event.matches))
startButton.addEventListener('click', () => void startSingleRace())
hud.pause.addEventListener('click', () => race?.togglePause())
hud.continue.addEventListener('click', () => {
  if (lan.inRace) lan.returnToLobby()
  else if (phase === 'finished') void startSingleRace()
  else {
    race?.togglePause()
    void display.enter()
    display.focus()
  }
})
hud.back.addEventListener('click', async () => {
  if (lan.inRace) await lan.leave()
  else {
    selectTrack(selectedTrack)
    await display.exit()
  }
  hud.cards[selectedTrack].focus({ preventScroll: true })
})
element('help').addEventListener('click', () => {
  help.showModal()
  blurRace()
})
element('close-help').addEventListener('click', () => help.close())
help.addEventListener('close', () => {
  if (phase === 'paused') hud.continue.focus({ preventScroll: true })
})

window.addEventListener('keydown', event => {
  if (help.open || lan.dialog.open || !hud.rotationPrompt.hidden) return
  if (!lan.inRace && event.key === 'Escape' && !event.repeat && (isDrivingPhase(phase) || phase === 'paused')) {
    event.preventDefault()
    race?.togglePause()
    if (phase !== 'paused') display.focus()
  }
  if (!arrowKeys.has(event.key) || !isDrivingPhase(phase)) return
  event.preventDefault()
  race?.setKey(event.key, true)
})
window.addEventListener('keyup', event => race?.setKey(event.key, false))
window.addEventListener('blur', blurRace)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) blurRace()
})
