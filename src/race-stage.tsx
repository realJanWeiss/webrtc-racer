import type { Ref } from 'react'
import { colors, isDrivingPhase, laps, maxSpeed, tracks } from './game-config'
import type { GameController } from './game-controller'
import type { GameView } from './game-view'
import { digits, Icon } from './ui'

type StageRefs = {
  stage: Ref<HTMLElement>
  canvas: Ref<HTMLCanvasElement>
  map: Ref<HTMLCanvasElement>
  stick: Ref<HTMLDivElement>
  pedals: Ref<HTMLDivElement>
  continue: Ref<HTMLButtonElement>
}

const speedBars = Array.from({ length: 14 }, (_, index) => index)

function formatTime(seconds: number) {
  const ms = Math.floor(seconds * 1000)
  return `${digits(Math.floor(ms / 60000))}:${digits(Math.floor(ms / 1000) % 60)}.${digits(ms % 1000, 3)}`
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
  const riderCount = race?.riderCount ?? colors.length
  const track = tracks[view.track]
  const [first, second] = track.name.split(' ')
  const time = formatTime(race?.time ?? 0)
  const bars = Math.ceil((race?.speed ?? 0) / Math.round(maxSpeed * 3.6) * speedBars.length)

  return (
    <section ref={nodes.stage} className="stage" aria-label="Motorradrennen" tabIndex={-1}
      data-phase={phase} data-track={track.id} data-rotate={waiting ? '' : undefined}
      data-lan-driving={online && active ? '' : undefined}>
      <canvas id="world" ref={nodes.canvas} aria-label="3D-Ansicht des Rennens" />
      <div className="screen-shade" />
      <div className="hud">
        <div className="race-stats">
          <div className="stat">
            <span>POSITION</span>
            <div><strong id="position">{digits(race?.position ?? 3)}</strong><small id="rider-count"> / {digits(riderCount)}</small></div>
          </div>
          <div className="stat">
            <span>RUNDE</span>
            <div><strong id="lap">{digits(race?.lap ?? 1)}</strong><small> / {digits(laps)}</small></div>
          </div>
        </div>
        <div className="map-box">
          <canvas id="map" ref={nodes.map} width={222} height={144} aria-label="Streckenkarte" />
          <div className="timer"><Icon name="clock" /><span id="time">{time}</span></div>
        </div>
      </div>
      <div className="intro">
        <div className="track-type"><span /><span id="track-type">{track.location}</span></div>
        <h1 id="track-name">{first}<br /><em>{second}</em></h1>
        <div className="race-meta">
          <span><Icon name="flag" /> {laps} Runden</span><span><Icon name="riders" /> {colors.length - 1} Gegner</span>
        </div>
        <div className="race-actions">
          <button className="primary-button" type="button" id="start" disabled={status !== 'ready' || view.starting}
            onClick={() => void getGame()?.start()}>
            <Icon name="play" /> {status === 'loading' ? 'Spiel wird geladen …' : 'Einzelrennen'}
          </button>
          <button className="outline-button" type="button" id="lan" disabled={status !== 'ready'}
            onClick={() => getGame()?.lan.openFromButton()}>
            <Icon name="riders" /> LAN-Multiplayer
          </button>
        </div>
        <p id="error" role="alert" hidden={status !== 'unavailable' && status !== 'load-failed'}>
          {status === 'load-failed'
            ? 'Das Spiel konnte nicht geladen werden. Lade die Seite neu.'
            : 'Die 3D-Ansicht benötigt WebGL 2. Aktiviere die Hardwarebeschleunigung oder öffne das Spiel in einem anderen Browser.'}
        </p>
      </div>
      <div className="speedometer" aria-label="Geschwindigkeit">
        <div className="speed-number"><span id="speed">{digits(race?.speed ?? 0, 3)}</span><small>KM/H</small></div>
        <div className="speed-bars" id="speed-bars" aria-hidden="true">
          {speedBars.map(index => <i key={index} className={index < bars ? 'lit' : undefined} />)}
        </div>
      </div>
      <div className="stage-actions">
        <button type="button" id="pause" className="outline-button" aria-label="Rennen pausieren" hidden={online || !active}
          onClick={() => getGame()?.pause()}><Icon name="pause" /></button>
        <button type="button" id="lan-fullscreen" className="outline-button" aria-label="Vollbild starten" title="Vollbild starten"
          hidden={!online || !active || !document.fullscreenEnabled} onClick={() => getGame()?.fullscreen()}>
          <Icon name="fullscreen" />
        </button>
        <button type="button" id="lan-exit" className="outline-button" aria-label="LAN-Rennen verlassen" title="LAN-Rennen verlassen"
          hidden={!online || !active} onClick={() => void getGame()?.lan.leave()}><Icon name="close" /></button>
      </div>
      <div id="countdown" className="countdown" role="status">{race?.count}</div>
      <div id="overlay" className="overlay" hidden={phase !== 'paused' && !finished}>
        <div className="overlay-panel">
          <div id="overlay-label" className="track-type">{finished ? 'Ziel erreicht' : 'Rennen pausiert'}</div>
          <h2 id="overlay-title">{finished ? race.position === 1 ? 'Gewonnen!' : `Platz ${race.position} von ${riderCount}` : 'Pause'}</h2>
          <p id="overlay-detail">{finished ? `${track.name} · ${time}` : ''}</p>
          <button type="button" className="primary-button" id="continue" ref={nodes.continue}
            disabled={view.starting} onClick={() => getGame()?.continueRace()}>
            <Icon name="play" /> {online ? 'Zur LAN-Lobby' : finished ? 'Nochmal fahren' : 'Weiterfahren'}
          </button>
          <button type="button" className="plain-button" id="return" onClick={returnToTracks}>
            {online ? 'LAN-Spiel verlassen' : 'Zur Streckenauswahl'}
          </button>
        </div>
      </div>
      <div className="touch-controls" role="group" aria-label="Touch-Steuerung">
        <div id="steering-stick" ref={nodes.stick} className="steering-stick" role="group" aria-label="Analoger Lenkjoystick für die linke Hand">
          <span className="stick-track" aria-hidden="true" />
          <span className="stick-thumb" aria-hidden="true" />
        </div>
        <div id="pedals" ref={nodes.pedals} className="touch-pad" role="group" aria-label="Gas und Bremse für die rechte Hand">
          <button type="button" tabIndex={-1} data-key="ArrowDown" aria-label="Bremsen">Bremse</button>
          <button type="button" tabIndex={-1} data-key="ArrowUp" aria-label="Gas geben">Gas</button>
        </div>
      </div>
      <div id="rotate-phone" className="overlay rotate-phone" role="status" hidden={!waiting}>
        <div className="overlay-panel">
          <h2>Dreh dein Handy</h2>
          <p>Halte dein Gerät im Querformat, um zu fahren.</p>
          <button type="button" className="outline-button" id="rotate-fullscreen" hidden={!view.canRotateFullscreen}
            onClick={() => getGame()?.requestLandscape()}>
            Querformat im Vollbild öffnen
          </button>
        </div>
      </div>
    </section>
  )
}
