import { useLayoutEffect, useRef, useSyncExternalStore, type ComponentProps, type ReactNode, type RefObject } from 'react'
import { isDrivingPhase, laps, maxSpeed, riderSlots, tracksById } from './game-config'
import type { GameController } from './game-controller'
import type { GameView, RaceHud } from './game-view'
import { OutlineButton, PlainButton, PlayButton } from './ui/buttons'
import { Icon } from './ui/icon'
import { RaceActions } from './ui/race-actions'
import type { ViewStore } from './view-store'
import styles from './race-stage.module.css'
import touchStyles from './touch-controls.module.css'

type StageRefs = {
  stage: RefObject<HTMLElement | null>
  canvas: RefObject<HTMLCanvasElement | null>
  map: RefObject<HTMLCanvasElement | null>
  stick: RefObject<HTMLDivElement | null>
  pedals: RefObject<HTMLDivElement | null>
  help: RefObject<HTMLDialogElement | null>
  continue: RefObject<HTMLButtonElement | null>
}

const digits = (value: number, length = 2) => String(value).padStart(length, '0')
const speedBars = Array.from({ length: 14 }, (_, index) => index)
const elapsedMilliseconds = ({ time }: RaceHud) => Math.floor(time * 1000)

function formatTime(ms: number) {
  return `${digits(Math.floor(ms / 60000))}:${digits(Math.floor(ms / 1000) % 60)}.${digits(ms % 1000, 3)}`
}

function RaceTime({ hud }: { hud: ViewStore<RaceHud> }) {
  const clock = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const node = clock.current
    if (!node) return
    const text = document.createTextNode('')
    node.appendChild(text)
    let displayedMs: number | undefined
    const updateClock = () => {
      const ms = elapsedMilliseconds(hud.getSnapshot())
      if (ms === displayedMs) return
      displayedMs = ms
      text.data = formatTime(ms)
    }

    // Update the clock text with telemetry without scheduling a React render.
    updateClock()
    const unsubscribe = hud.subscribe(updateClock)
    return () => {
      unsubscribe()
      text.remove()
    }
  }, [hud])

  return <span id="time" ref={clock} />
}

function RacePosition({ hud }: { hud: ViewStore<RaceHud> }) {
  const position = useSyncExternalStore(hud.subscribe, () => hud.getSnapshot().position)
  const riderCount = useSyncExternalStore(hud.subscribe, () => hud.getSnapshot().riderCount)
  return <RaceStat label="POSITION" id="position" value={position} total={riderCount} totalId="rider-count" />
}

function RaceLap({ hud }: { hud: ViewStore<RaceHud> }) {
  const lap = useSyncExternalStore(hud.subscribe, () => hud.getSnapshot().lap)
  return <RaceStat label="RUNDE" id="lap" value={lap} total={laps} />
}

function SpeedNumber({ hud }: { hud: ViewStore<RaceHud> }) {
  const speed = useSyncExternalStore(hud.subscribe, () => hud.getSnapshot().speed)
  return <div className={styles.speedNumber}><span id="speed">{digits(speed, 3)}</span><small>KM/H</small></div>
}

function SpeedBars({ hud }: { hud: ViewStore<RaceHud> }) {
  const lit = useSyncExternalStore(hud.subscribe, () =>
    Math.ceil(hud.getSnapshot().speed / Math.round(maxSpeed * 3.6) * speedBars.length))

  return (
    <div className={styles.speedBars} id="speed-bars" aria-hidden="true">
      {speedBars.map(index => <i key={index} className={index < lit ? styles.lit : undefined} />)}
    </div>
  )
}

function Countdown({ hud }: { hud: ViewStore<RaceHud> }) {
  const count = useSyncExternalStore(hud.subscribe, () => hud.getSnapshot().count)
  return <div id="countdown" className={styles.countdown} role="status">{count}</div>
}

function RaceStat({ label, id, value, total, totalId }: {
  label: string
  id: string
  value: number
  total: number
  totalId?: string
}) {
  return (
    <div className={styles.stat}>
      <span>{label}</span>
      <div><strong id={id}>{digits(value)}</strong><small id={totalId}> / {digits(total)}</small></div>
    </div>
  )
}

function StageOverlay({ children, className, ...props }: ComponentProps<'div'>) {
  return (
    <div {...props} className={className ? `${styles.overlay} ${className}` : styles.overlay}>
      <div className={styles.overlayPanel}>{children}</div>
    </div>
  )
}

export function RaceStage({ gameView, hud, nodes, guestOnly, hidden, getGame, returnToTracks }: {
  gameView: ViewStore<GameView>
  hud: ViewStore<RaceHud>
  nodes: StageRefs
  guestOnly: boolean
  hidden: boolean
  getGame: () => GameController | undefined
  returnToTracks: () => void
}) {
  return (
    <StageFrame gameView={gameView} nodes={nodes} hidden={hidden} getGame={getGame}>
      <canvas id="world" className={styles.world} ref={nodes.canvas} aria-label="3D-Ansicht des Rennens" />
      <div className={styles.screenShade} />
      <div className={styles.hud}>
        <div>
          <div className={styles.raceStats}>
            <RacePosition hud={hud} />
            <RaceLap hud={hud} />
          </div>
          <ControllerIndicator gameView={gameView} />
        </div>
        <div className={styles.mapBox}>
          <canvas id="map" className={styles.map} ref={nodes.map} width={222} height={144} aria-label="Streckenkarte" />
          <div className={styles.timer}><Icon name="clock" /><RaceTime hud={hud} /></div>
        </div>
      </div>
      {!guestOnly && <RaceIntro gameView={gameView} getGame={getGame} />}
      <div className={styles.speedometer} aria-label="Geschwindigkeit">
        <SpeedNumber hud={hud} />
        <SpeedBars hud={hud} />
      </div>
      <DrivingActions gameView={gameView} getGame={getGame} />
      <Countdown hud={hud} />
      <RaceOverlay gameView={gameView} hud={hud} continueButton={nodes.continue}
        getGame={getGame} returnToTracks={returnToTracks} />
      <div className={touchStyles.touchControls} role="group" aria-label="Touch-Steuerung">
        <div id="steering-stick" ref={nodes.stick} className={touchStyles.steeringStick} role="group" aria-label="Analoger Lenkjoystick für die linke Hand">
          <span className={touchStyles.stickTrack} aria-hidden="true" />
          <span className={touchStyles.stickThumb} aria-hidden="true" />
        </div>
        <div id="pedals" ref={nodes.pedals} className={touchStyles.touchPad} role="group" aria-label="Gas und Bremse für die rechte Hand">
          <button type="button" tabIndex={-1} data-key="ArrowDown" aria-label="Bremsen">Bremse</button>
          <button type="button" tabIndex={-1} data-key="ArrowUp" aria-label="Gas geben">Gas</button>
        </div>
      </div>
      <LandscapeOverlay gameView={gameView} getGame={getGame} />
    </StageFrame>
  )
}

type RaceControlsProps = {
  gameView: ViewStore<GameView>
  getGame: () => GameController | undefined
}

function StageFrame({ gameView, nodes, hidden, getGame, children }: RaceControlsProps & {
  nodes: StageRefs
  hidden: boolean
  children: ReactNode
}) {
  const { phase, waitingForLandscape: waiting } = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().race)
  const track = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().track)
  const lanDriving = useSyncExternalStore(gameView.subscribe, () => {
    const { online, race } = gameView.getSnapshot()
    return online && isDrivingPhase(race.phase)
  })

  const previous = useRef({ phase, waiting, hidden })
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { phase, waiting, hidden }
    if (before.hidden && !hidden) getGame()?.showJoinedRace()
    if (before.waiting && !waiting && isDrivingPhase(phase)) getGame()?.focusRace()
    if (before.phase === phase) return
    if (phase === 'racing' && before.phase === 'countdown') nodes.stage.current?.focus({ preventScroll: true })
    if ((phase === 'paused' || phase === 'finished') && !nodes.help.current?.open && document.hasFocus()) {
      nodes.continue.current?.focus({ preventScroll: true })
    }
  }, [getGame, nodes, phase, waiting, hidden])

  return (
    <section ref={nodes.stage} className={styles.stage} aria-label="Motorradrennen" tabIndex={-1} hidden={hidden}
      data-phase={phase} data-track={track} data-rotate={waiting ? '' : undefined}
      data-lan-driving={lanDriving ? '' : undefined}>
      {children}
    </section>
  )
}

function RaceIntro({ gameView, getGame }: RaceControlsProps) {
  const trackId = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().track)
  const status = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().status)
  const starting = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().starting)
  const track = tracksById[trackId]
  const [first, second] = track.name.split(' ')

  return (
    <div className={styles.intro}>
      <div className={styles.trackType}><span /><span id="track-type">{track.location}</span></div>
      <h1 id="track-name">{first}<br /><em>{second}</em></h1>
      <div className={styles.raceMeta}>
        <span><Icon name="flag" /> {laps} Runden</span><span><Icon name="riders" /> {riderSlots.length - 1} Gegner</span>
      </div>
      <RaceActions>
        <PlayButton id="start" disabled={status !== 'ready' || starting} onClick={() => void getGame()?.start()}>
          {status === 'loading' ? 'Spiel wird geladen …' : 'Einzelrennen'}
        </PlayButton>
        <OutlineButton id="lan" disabled={status !== 'ready'}
          onClick={() => getGame()?.lan.openFromButton()}>
          <Icon name="riders" /> LAN-Multiplayer
        </OutlineButton>
      </RaceActions>
      <p id="error" className={styles.error} role="alert" hidden={status !== 'unavailable' && status !== 'load-failed'}>
        {status === 'load-failed'
          ? 'Das Spiel konnte nicht geladen werden. Lade die Seite neu.'
          : 'Die 3D-Ansicht benötigt WebGL 2. Aktiviere die Hardwarebeschleunigung oder öffne das Spiel in einem anderen Browser.'}
      </p>
    </div>
  )
}

function ControllerIndicator({ gameView }: Pick<RaceControlsProps, 'gameView'>) {
  const wheel = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().wheel)
  return (
    <div className={styles.controllerStatus} data-wheel={wheel} role="status" hidden={wheel === 'unpaired'}>
      <Icon name="phone" /> {wheel === 'connected' ? 'Handy verbunden' : 'Handy getrennt'}
    </div>
  )
}

function DrivingActions({ gameView, getGame }: RaceControlsProps) {
  const mode = useSyncExternalStore(gameView.subscribe, () => {
    const { race, online } = gameView.getSnapshot()
    if (!isDrivingPhase(race.phase)) return
    return online ? 'lan' : 'solo'
  })
  if (!mode) return null

  return (
    <div className={styles.stageActions}>
      {mode === 'lan' ? (
        <>
          <OutlineButton id="lan-fullscreen" className={styles.lanFullscreen} aria-label="Vollbild starten" title="Vollbild starten"
            hidden={!document.fullscreenEnabled} onClick={() => getGame()?.fullscreen()}>
            <Icon name="fullscreen" />
          </OutlineButton>
          <OutlineButton id="lan-exit" aria-label="LAN-Rennen verlassen" title="LAN-Rennen verlassen"
            onClick={() => void getGame()?.lan.leave()}><Icon name="close" /></OutlineButton>
        </>
      ) : (
        <OutlineButton id="pause" aria-label="Rennen pausieren" onClick={() => getGame()?.pause()}>
          <Icon name="pause" />
        </OutlineButton>
      )}
    </div>
  )
}

function RaceOverlay({ gameView, hud, continueButton, getGame, returnToTracks }: RaceControlsProps & {
  hud: ViewStore<RaceHud>
  continueButton: StageRefs['continue']
  returnToTracks: () => void
}) {
  const phase = useSyncExternalStore(gameView.subscribe, () => {
    const { race } = gameView.getSnapshot()
    if (race.phase === 'paused' || race.phase === 'finished') return race.phase
  })
  const finished = phase === 'finished'
  const online = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().online)
  const starting = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().starting)
  const disconnected = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().wheel === 'disconnected') &&
    phase === 'paused'
  const resultTrack = useSyncExternalStore(gameView.subscribe, () => finished ? gameView.getSnapshot().track : undefined)

  return (
    <StageOverlay id="overlay" hidden={!phase}>
      <div id="overlay-label" className={styles.trackType}>{finished ? 'Ziel erreicht' : 'Rennen pausiert'}</div>
      {resultTrack === undefined ? (
        <h2 id="overlay-title">{disconnected ? 'Handy getrennt' : 'Pause'}</h2>
      ) : (
        <RaceResult hud={hud} track={resultTrack} />
      )}
      {disconnected && (
        <>
          <p role="status">Die Verbindung zum Handy wurde unterbrochen. Das Rennen ist pausiert.</p>
          <OutlineButton onClick={() => getGame()?.lan.openWheel()}>Handy erneut verbinden</OutlineButton>
        </>
      )}
      <PlayButton id="continue" className={styles.continueButton} ref={continueButton}
        disabled={starting} onClick={() => getGame()?.continueRace()}>
        {online ? 'Zur LAN-Lobby' : finished ? 'Nochmal fahren' : disconnected ? 'Ohne Handy weiterfahren' : 'Weiterfahren'}
      </PlayButton>
      <PlainButton id="return" onClick={returnToTracks}>
        {online ? 'LAN-Spiel verlassen' : 'Zur Streckenauswahl'}
      </PlainButton>
    </StageOverlay>
  )
}

function RaceResult({ hud, track }: { hud: ViewStore<RaceHud>; track: GameView['track'] }) {
  const position = useSyncExternalStore(hud.subscribe, () => hud.getSnapshot().position)
  const riderCount = useSyncExternalStore(hud.subscribe, () => hud.getSnapshot().riderCount)
  const time = useSyncExternalStore(hud.subscribe, () => elapsedMilliseconds(hud.getSnapshot()))

  return (
    <>
      <h2 id="overlay-title">{position === 1 ? 'Gewonnen!' : `Platz ${position} von ${riderCount}`}</h2>
      <p id="overlay-detail">{tracksById[track].name} · {formatTime(time)}</p>
    </>
  )
}

function LandscapeOverlay({ gameView, getGame }: RaceControlsProps) {
  const waiting = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().race.waitingForLandscape)
  const canRotate = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().canRotateFullscreen)

  return (
    <StageOverlay id="rotate-phone" className={styles.rotatePhone} role="status" hidden={!waiting}>
      <h2>Dreh dein Handy</h2>
      <p>Halte dein Gerät im Querformat, um zu fahren.</p>
      <OutlineButton id="rotate-fullscreen" hidden={!canRotate}
        onClick={() => getGame()?.requestLandscape()}>
        Querformat im Vollbild öffnen
      </OutlineButton>
    </StageOverlay>
  )
}
