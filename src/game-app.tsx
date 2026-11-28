import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isDrivingPhase, tracks, type RacePhase, type TrackId } from './game-config'
import type { GameController } from './game-controller'
import { initialGameView } from './game-view'
import { LanDialog } from './lan-dialog'
import { initialLanView } from './lan-view'
import { RaceStage } from './race-stage'
import { HelpDialog } from './help-dialog'
import { KeyboardBar } from './keyboard-controls'
import { OutlineButton } from './ui/buttons'
import { Icon } from './ui/icon'
import styles from './game-app.module.css'

export function GameApp() {
  const [view, setView] = useState(initialGameView)
  const [lanView, setLanView] = useState(initialLanView)
  const stage = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<HTMLCanvasElement>(null)
  const stick = useRef<HTMLDivElement>(null)
  const pedals = useRef<HTMLDivElement>(null)
  const help = useRef<HTMLDialogElement>(null)
  const lobby = useRef<HTMLDialogElement>(null)
  const continueButton = useRef<HTMLButtonElement>(null)
  const trackCards = useRef<Partial<Record<TrackId, HTMLButtonElement | null>>>({})
  const game = useRef<GameController>(null)
  const selectedBeforeLoad = useRef(initialGameView.track)
  const getGame = useCallback(() => game.current ?? undefined, [])
  const getLan = useCallback(() => game.current?.lan, [])

  useEffect(() => {
    let cancelled = false

    async function loadGame() {
      try {
        const { GameController } = await import('./game-controller')
        if (cancelled) return
        const controller = new GameController({
          stage: stage.current!,
          canvas: canvas.current!,
          map: map.current!,
          stick: stick.current!,
          pedals: pedals.current!,
          help: help.current!,
          lobby: lobby.current!,
        }, setView, setLanView)
        game.current = controller
        controller.mount(selectedBeforeLoad.current)
      } catch (error) {
        if (cancelled) return
        console.error(error)
        game.current?.dispose()
        game.current = null
        setView({ ...initialGameView, track: selectedBeforeLoad.current, status: 'load-failed' })
      }
    }

    void loadGame()
    return () => {
      cancelled = true
      game.current?.dispose()
      game.current = null
    }
  }, [])

  const phase = view.race?.phase ?? 'ready'
  const waiting = view.race?.waitingForLandscape ?? false
  const previous = useRef<{ phase: RacePhase; waiting: boolean }>({ phase: 'ready', waiting: false })
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { phase, waiting }
    if (before.waiting && !waiting && isDrivingPhase(phase)) game.current?.focusRace()
    if (before.phase === phase) return
    if (phase === 'racing' && before.phase === 'countdown') stage.current?.focus({ preventScroll: true })
    if ((phase === 'paused' || phase === 'finished') && !help.current?.open && document.hasFocus()) {
      continueButton.current?.focus({ preventScroll: true })
    }
  }, [phase, waiting])

  function selectTrack(track: TrackId) {
    if (game.current) {
      game.current.selectTrack(track)
      return
    }
    selectedBeforeLoad.current = track
    setView(current => ({ ...current, track }))
  }

  async function returnToTracks() {
    const track = await game.current?.backToTracks()
    if (track !== undefined) trackCards.current[track]?.focus({ preventScroll: true })
  }

  return (
    <>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <img className={styles.brand} src={`${import.meta.env.BASE_URL}webrtc-racer.svg`} width={246} height={44} alt="WebRTC racer" />
          <OutlineButton id="help" onClick={() => {
            if (game.current) game.current.showHelp()
            else help.current?.showModal()
          }}>
            <Icon name="keyboard" /><span>Steuerung</span>
          </OutlineButton>
        </div>
      </header>
      <main className={styles.main}>
        <RaceStage view={view} nodes={{ stage, canvas, map, stick, pedals, continue: continueButton }}
          getGame={getGame} returnToTracks={() => void returnToTracks()} />
        <section className={styles.selection} aria-labelledby="selection-title">
          <h2 id="selection-title"><Icon name="flag" /> Strecke wählen</h2>
          <div className={styles.trackGrid}>
            {tracks.map(track => (
              <button key={track.id} className={styles.trackCard} type="button" data-track={track.id}
                ref={node => { trackCards.current[track.id] = node }}
                aria-pressed={track.id === view.track} disabled={view.online || (phase !== 'ready' && phase !== 'finished')}
                onClick={() => selectTrack(track.id)}>
                <div className={styles.trackThumb} style={view.thumbnails[track.id] ? { backgroundImage: `url("${view.thumbnails[track.id]}")` } : undefined} />
                <div className={styles.trackCardCopy}><span>{track.location}</span><strong>{track.name}</strong><small>{track.subtitle}</small></div>
                <span className={styles.trackRadio}><Icon name="check" /></span>
              </button>
            ))}
          </div>
        </section>
        <KeyboardBar />
      </main>
      <LanDialog ref={lobby} view={lanView} getSession={getLan} />
      <HelpDialog ref={help} onClose={() => {
        if (phase === 'paused') continueButton.current?.focus({ preventScroll: true })
      }} />
    </>
  )
}
