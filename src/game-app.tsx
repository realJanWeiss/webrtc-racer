import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { isDrivingPhase, tracks, type RacePhase } from './game-config'
import type { GameController } from './game-controller'
import { initialGameView } from './game-view'
import { LanDialog } from './lan-dialog'
import { initialLanView } from './lan-view'
import { RaceStage } from './race-stage'
import { Icon } from './ui'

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
  const trackCards = useRef<Array<HTMLButtonElement | null>>([])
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

  function selectTrack(track: number) {
    if (game.current) {
      game.current.selectTrack(track)
      return
    }
    selectedBeforeLoad.current = track
    setView(current => ({ ...current, track }))
  }

  async function returnToTracks() {
    const index = await game.current?.backToTracks()
    if (index !== undefined) trackCards.current[index]?.focus({ preventScroll: true })
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <img className="brand" src={`${import.meta.env.BASE_URL}webrtc-racer.svg`} width={246} height={44} alt="WebRTC racer" />
          <button type="button" className="outline-button" id="help" onClick={() => {
            if (game.current) game.current.showHelp()
            else help.current?.showModal()
          }}>
            <Icon name="keyboard" /><span>Steuerung</span>
          </button>
        </div>
      </header>
      <main>
        <RaceStage view={view} nodes={{ stage, canvas, map, stick, pedals, continue: continueButton }}
          getGame={getGame} returnToTracks={() => void returnToTracks()} />
        <section className="selection" aria-labelledby="selection-title">
          <h2 id="selection-title"><Icon name="flag" /> Strecke wählen</h2>
          <div className="track-grid">
            {tracks.map((track, index) => (
              <button key={track.id} className="track-card" type="button" data-track={index}
                ref={node => { trackCards.current[index] = node }}
                aria-pressed={index === view.track} disabled={view.online || (phase !== 'ready' && phase !== 'finished')}
                onClick={() => selectTrack(index)}>
                <div className="track-thumb" style={view.thumbnails[index] ? { backgroundImage: `url("${view.thumbnails[index]}")` } : undefined} />
                <div className="track-card-copy"><span>{track.location}</span><strong>{track.name}</strong><small>{track.subtitle}</small></div>
                <span className="track-radio"><Icon name="check" /></span>
              </button>
            ))}
          </div>
        </section>
        <footer className="keybar" aria-label="Tastaturbelegung">
          <span><kbd>↑</kbd> Gas</span>
          <span><kbd>↓</kbd> Bremse</span>
          <span><kbd>←</kbd><kbd>→</kbd> Lenken</span>
          <span><kbd>Esc</kbd> Pause</span>
        </footer>
      </main>
      <LanDialog dialogRef={lobby} view={lanView} getSession={getLan} />
      <HelpDialog dialogRef={help} onClose={() => {
        if (phase === 'paused') continueButton.current?.focus({ preventScroll: true })
      }} />
    </>
  )
}

function HelpDialog({ dialogRef, onClose }: { dialogRef: RefObject<HTMLDialogElement | null>; onClose: () => void }) {
  return (
    <dialog id="controls-dialog" ref={dialogRef} aria-labelledby="controls-title" onClose={onClose}>
      <div className="dialog-heading">
        <h2 id="controls-title">Steuerung</h2>
        <button type="button" className="outline-button" id="close-help" aria-label="Schließen"
          onClick={() => dialogRef.current?.close()}><Icon name="close" /></button>
      </div>
      <p className="touch-help">
        Setze den linken Daumen auf das Lenkfeld. Schiebe ihn vom Aufsetzpunkt aus nach links oder rechts.
        Kleine Bewegungen lenken leicht ein. Lass los, um die Lenkung zu zentrieren.
        Halte mit dem rechten Daumen Gas oder Bremse gedrückt. Tippe oben auf die Pausentaste, um das Rennen anzuhalten.
      </p>
      <dl>
        <div><dt>Gas geben</dt><dd><kbd>↑</kbd></dd></div>
        <div><dt>Bremsen</dt><dd><kbd>↓</kbd></dd></div>
        <div><dt>Lenken</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
        <div><dt>Pause</dt><dd><kbd>Esc</kbd></dd></div>
      </dl>
      <p className="control-tip">Lenke in die Kurve ein und bremse vor engen Kurven.</p>
    </dialog>
  )
}
