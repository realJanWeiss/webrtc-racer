import type { ComponentProps, Ref } from 'react'
import { isDrivingPhase, laps, maxSpeed, riderSlots, tracksById } from './game-config'
import type { GameController } from './game-controller'
import type { GameView } from './game-view'
import { OutlineButton, PlainButton, PlayButton } from './ui/buttons'
import { Icon } from './ui/icon'
import { RaceActions } from './ui/race-actions'
import styles from './race-stage.module.css'
import touchStyles from './touch-controls.module.css'

type StageRefs = {
  stage: Ref<HTMLElement>
  canvas: Ref<HTMLCanvasElement>
  map: Ref<HTMLCanvasElement>
  stick: Ref<HTMLDivElement>
  pedals: Ref<HTMLDivElement>
  continue: Ref<HTMLButtonElement>
}

const digits = (value: number, length = 2) => String(value).padStart(length, '0')
const speedBars = Array.from({ length: 14 }, (_, index) => index)

function formatTime(seconds: number) {
  const ms = Math.floor(seconds * 1000)
  return `${digits(Math.floor(ms / 60000))}:${digits(Math.floor(ms / 1000) % 60)}.${digits(ms % 1000, 3)}`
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

export function RaceStage({ view, nodes, getGame, returnToTracks }: {
  view: GameView
  nodes: StageRefs
  getGame: () => GameController | undefined
  returnToTracks: () => void
}) {
  const { race, online, status } = view
  const phase = race?.phase ?? 'ready'
  const active = isDrivingPhase(phase)
  const finished = race?.phase === 'finished'
  const waiting = race?.waitingForLandscape ?? false
  const riderCount = race?.riderCount ?? riderSlots.length
  const track = tracksById[view.track]
  const [first, second] = track.name.split(' ')
  const time = formatTime(race?.time ?? 0)
  const bars = Math.ceil((race?.speed ?? 0) / Math.round(maxSpeed * 3.6) * speedBars.length)

  return (
    <section ref={nodes.stage} className={styles.stage} aria-label="Motorradrennen" tabIndex={-1}
      data-phase={phase} data-track={track.id} data-rotate={waiting ? '' : undefined}
      data-lan-driving={online && active ? '' : undefined}>
      <canvas id="world" className={styles.world} ref={nodes.canvas} aria-label="3D-Ansicht des Rennens" />
      <div className={styles.screenShade} />
      <div className={styles.hud}>
        <div className={styles.raceStats}>
          <RaceStat label="POSITION" id="position" value={race?.position ?? 3} total={riderCount} totalId="rider-count" />
          <RaceStat label="RUNDE" id="lap" value={race?.lap ?? 1} total={laps} />
        </div>
        <div className={styles.mapBox}>
          <canvas id="map" className={styles.map} ref={nodes.map} width={222} height={144} aria-label="Streckenkarte" />
          <div className={styles.timer}><Icon name="clock" /><span id="time">{time}</span></div>
        </div>
      </div>
      <div className={styles.intro}>
        <div className={styles.trackType}><span /><span id="track-type">{track.location}</span></div>
        <h1 id="track-name">{first}<br /><em>{second}</em></h1>
        <div className={styles.raceMeta}>
          <span><Icon name="flag" /> {laps} Runden</span><span><Icon name="riders" /> {riderSlots.length - 1} Gegner</span>
        </div>
        <RaceActions>
          <PlayButton id="start" disabled={status !== 'ready' || view.starting} onClick={() => void getGame()?.start()}>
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
      <div className={styles.speedometer} aria-label="Geschwindigkeit">
        <div className={styles.speedNumber}><span id="speed">{digits(race?.speed ?? 0, 3)}</span><small>KM/H</small></div>
        <div className={styles.speedBars} id="speed-bars" aria-hidden="true">
          {speedBars.map(index => <i key={index} className={index < bars ? styles.lit : undefined} />)}
        </div>
      </div>
      {active && (
        <div className={styles.stageActions}>
          {online ? (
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
      )}
      <div id="countdown" className={styles.countdown} role="status">{race?.count}</div>
      <StageOverlay id="overlay" hidden={phase !== 'paused' && !finished}>
        <div id="overlay-label" className={styles.trackType}>{finished ? 'Ziel erreicht' : 'Rennen pausiert'}</div>
        <h2 id="overlay-title">{finished ? race.position === 1 ? 'Gewonnen!' : `Platz ${race.position} von ${riderCount}` : 'Pause'}</h2>
        <p id="overlay-detail">{finished ? `${track.name} · ${time}` : ''}</p>
        <PlayButton id="continue" className={styles.continueButton} ref={nodes.continue}
          disabled={view.starting} onClick={() => getGame()?.continueRace()}>
          {online ? 'Zur LAN-Lobby' : finished ? 'Nochmal fahren' : 'Weiterfahren'}
        </PlayButton>
        <PlainButton id="return" onClick={returnToTracks}>
          {online ? 'LAN-Spiel verlassen' : 'Zur Streckenauswahl'}
        </PlainButton>
      </StageOverlay>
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
      <StageOverlay id="rotate-phone" className={styles.rotatePhone} role="status" hidden={!waiting}>
        <h2>Dreh dein Handy</h2>
        <p>Halte dein Gerät im Querformat, um zu fahren.</p>
        <OutlineButton id="rotate-fullscreen" hidden={!view.canRotateFullscreen}
          onClick={() => getGame()?.requestLandscape()}>
          Querformat im Vollbild öffnen
        </OutlineButton>
      </StageOverlay>
    </section>
  )
}
