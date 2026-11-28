import { createRef, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { tracks, type TrackId } from './game-config'
import type { GameController } from './game-controller'
import { initialGameView, initialRaceHud, type GameView } from './game-view'
import { LanDialog } from './lan-dialog'
import { initialLanView } from './lan-view'
import { RaceStage } from './race-stage'
import { HelpDialog } from './help-dialog'
import { KeyboardBar } from './keyboard-controls'
import { OutlineButton } from './ui/buttons'
import { Icon } from './ui/icon'
import { createViewStore, type ViewStore } from './view-store'
import styles from './game-app.module.css'

export function GameApp() {
  const [gameView] = useState(() => createViewStore(initialGameView))
  const [hud] = useState(() => createViewStore(initialRaceHud))
  const [lanView] = useState(() => createViewStore(initialLanView))
  const stage = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<HTMLCanvasElement>(null)
  const stick = useRef<HTMLDivElement>(null)
  const pedals = useRef<HTMLDivElement>(null)
  const help = useRef<HTMLDialogElement>(null)
  const lobby = useRef<HTMLDialogElement>(null)
  const continueButton = useRef<HTMLButtonElement>(null)
  const [trackCards] = useState(() => new Map(tracks.map(({ id }) => [id, createRef<HTMLButtonElement>()])))
  const game = useRef<GameController>(null)
  const selectedBeforeLoad = useRef(initialGameView.track)
  const getGame = () => game.current ?? undefined
  const getLan = () => game.current?.lan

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
        }, gameView.publish, hud.publish, lanView.publish)
        game.current = controller
        controller.mount(selectedBeforeLoad.current)
      } catch (error) {
        if (cancelled) return
        console.error(error)
        game.current?.dispose()
        game.current = null
        hud.publish(initialRaceHud)
        gameView.publish({ ...initialGameView, track: selectedBeforeLoad.current, status: 'load-failed' })
      }
    }

    void loadGame()
    return () => {
      cancelled = true
      game.current?.dispose()
      game.current = null
    }
  }, [gameView, hud, lanView])

  function selectTrack(track: TrackId) {
    if (game.current) {
      game.current.selectTrack(track)
      return
    }
    selectedBeforeLoad.current = track
    const current = gameView.getSnapshot()
    if (current.track !== track) gameView.publish({ ...current, track })
  }

  async function returnToTracks() {
    const track = await game.current?.backToTracks()
    if (track !== undefined) trackCards.get(track)?.current?.focus({ preventScroll: true })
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
        <RaceStage gameView={gameView} hud={hud} nodes={{ stage, canvas, map, stick, pedals, help, continue: continueButton }}
          getGame={getGame} returnToTracks={() => void returnToTracks()} />
        <TrackSelection gameView={gameView} cards={trackCards} selectTrack={selectTrack} />
        <KeyboardBar />
      </main>
      <LanDialog ref={lobby} store={lanView} getSession={getLan} />
      <HelpDialog ref={help} onClose={() => {
        if (gameView.getSnapshot().race.phase === 'paused') continueButton.current?.focus({ preventScroll: true })
      }} />
    </>
  )
}

function TrackSelection({ gameView, cards, selectTrack }: {
  gameView: ViewStore<GameView>
  cards: ReadonlyMap<TrackId, RefObject<HTMLButtonElement | null>>
  selectTrack: (track: TrackId) => void
}) {
  const selected = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().track)
  const thumbnails = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().thumbnails)
  const disabled = useSyncExternalStore(gameView.subscribe, () => {
    const { online, race: { phase } } = gameView.getSnapshot()
    return online || (phase !== 'ready' && phase !== 'finished')
  })

  return (
    <section className={styles.selection} aria-labelledby="selection-title">
      <h2 id="selection-title"><Icon name="flag" /> Strecke wählen</h2>
      <div className={styles.trackGrid}>
        {tracks.map(track => {
          const thumbnail = thumbnails[track.id]
          return (
            <button key={track.id} className={styles.trackCard} type="button" data-track={track.id}
              ref={cards.get(track.id)} aria-pressed={track.id === selected} disabled={disabled}
              onClick={() => selectTrack(track.id)}>
              <div className={styles.trackThumb} style={thumbnail ? { backgroundImage: `url("${thumbnail}")` } : undefined} />
              <div className={styles.trackCardCopy}><span>{track.location}</span><strong>{track.name}</strong><small>{track.subtitle}</small></div>
              <span className={styles.trackRadio}><Icon name="check" /></span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
