import { createRef, lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { isDrivingPhase, tracks, type TrackId } from './game-config'
import type { GameController } from './game-controller'
import { initialGameView, initialRaceHud, type GameView } from './game-view'
import { GuestLobby, LanDialog } from './lan-dialog'
import { invitePrefix, wheelInvitePrefix } from './lan-protocol'
import { initialLanView } from './lan-view'
import { RaceStage } from './race-stage'
import { HelpDialog } from './help-dialog'
import { KeyboardBar } from './keyboard-controls'
import { OutlineButton } from './ui/buttons'
import { Icon } from './ui/icon'
import { createViewStore, type ViewStore } from './view-store'
import styles from './game-app.module.css'

const PhoneControllerPage = lazy(() => import('./phone-controller-page'))

export function GameApp() {
  if (location.hash.startsWith(wheelInvitePrefix)) {
    return <Suspense><PhoneControllerPage /></Suspense>
  }
  return <RaceApp />
}

function RaceApp() {
  const [gameView] = useState(() => createViewStore(initialGameView))
  const [hud] = useState(() => createViewStore(initialRaceHud))
  const [lanView] = useState(() => createViewStore({ ...initialLanView, guestOnly: location.hash.startsWith(invitePrefix) }))
  const guestOnly = useSyncExternalStore(lanView.subscribe, () => lanView.getSnapshot().guestOnly)
  const lobbyOpen = useSyncExternalStore(lanView.subscribe, () => lanView.getSnapshot().open)
  const online = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().online)
  const guestLobby = guestOnly && (lobbyOpen || !online)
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
          lobby: lobby.current ?? undefined,
        }, gameView, hud.publish, lanView)
        game.current = controller
        controller.mount()
      } catch (error) {
        if (cancelled) return
        console.error(error)
        game.current?.dispose()
        game.current = null
        hud.publish(initialRaceHud)
        gameView.publish({ ...initialGameView, track: gameView.getSnapshot().track, status: 'load-failed' })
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
    gameView.patch({ track })
  }

  async function returnToTracks() {
    const track = await game.current?.backToTracks()
    if (track !== undefined) trackCards.get(track)?.current?.focus({ preventScroll: true })
  }

  return (
    <>
      {!guestOnly && <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <img className={styles.brand} src={`${import.meta.env.BASE_URL}webrtc-racer.svg`} width={246} height={44} alt="WebRTC racer" />
          <HeaderActions gameView={gameView} getGame={getGame} help={help} />
        </div>
      </header>}
      <main className={guestLobby ? styles.guestPage : styles.main}>
        <RaceStage gameView={gameView} hud={hud} nodes={{ stage, canvas, map, stick, pedals, help, continue: continueButton }}
          guestOnly={guestOnly} hidden={guestLobby} getGame={getGame} returnToTracks={() => void returnToTracks()} />
        {!guestOnly && <TrackSelection gameView={gameView} cards={trackCards} selectTrack={selectTrack} />}
        {!guestOnly && <KeyboardBar />}
        {guestLobby && <GuestLoadStatus gameView={gameView} />}
        {guestLobby && <GuestLobby store={lanView} getSession={getLan} />}
        {!guestOnly && <LanDialog ref={lobby} store={lanView} getSession={getLan} />}
      </main>
      <HelpDialog ref={help} onClose={() => {
        if (gameView.getSnapshot().race.phase === 'paused') continueButton.current?.focus({ preventScroll: true })
      }} />
    </>
  )
}

function GuestLoadStatus({ gameView }: { gameView: ViewStore<GameView> }) {
  const status = useSyncExternalStore(gameView.subscribe, () => gameView.getSnapshot().status)
  if (status === 'ready') return null
  return (
    <section aria-labelledby="guest-load-title" className={styles.guestLoad}>
      <h1 id="guest-load-title">LAN-Multiplayer</h1>
      {status === 'loading' ? <p role="status">Spiel wird geladen …</p> : (
        <p role="alert">{status === 'load-failed' ? 'Das Spiel konnte nicht geladen werden. Lade die Seite neu.'
          : 'Die 3D-Ansicht benötigt WebGL 2. Aktiviere die Hardwarebeschleunigung oder öffne das Spiel in einem anderen Browser.'}</p>
      )}
    </section>
  )
}

function HeaderActions({ gameView, getGame, help }: {
  gameView: ViewStore<GameView>
  getGame: () => GameController | undefined
  help: RefObject<HTMLDialogElement | null>
}) {
  const canPair = useSyncExternalStore(gameView.subscribe, () => {
    const { status, starting, online, race } = gameView.getSnapshot()
    return status === 'ready' && !starting && !online && !isDrivingPhase(race.phase)
  })

  return (
    <div className={styles.headerActions}>
      <OutlineButton id="wheel" disabled={!canPair} onClick={() => getGame()?.lan.openWheel()}>
        <Icon name="phone" /><span>Handy als Lenkrad</span>
      </OutlineButton>
      <OutlineButton id="help" onClick={() => {
        const game = getGame()
        if (game) game.showHelp()
        else help.current?.showModal()
      }}>
        <Icon name="keyboard" /><span>Steuerung</span>
      </OutlineButton>
    </div>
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
