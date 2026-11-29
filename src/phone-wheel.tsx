import { useLayoutEffect, useRef, useState } from 'react'
import { isDrivingPhase, type RacePhase } from './game-config'
import type { LanSession } from './lan-session'
import type { Controls } from './physics'
import { createRaceFullscreen } from './race-fullscreen'
import { bindPedals } from './touch-controls'
import { OutlineButton, PrimaryButton } from './ui/buttons'
import { Icon } from './ui/icon'
import { wheelRoll, wheelSteering } from './wheel-steering'
import styles from './phone-wheel.module.css'

type SensorStatus = 'off' | 'requesting' | 'waiting' | 'centering' | 'ready' | 'denied' | 'unavailable'

const centerHoldMs = 450

const sensorHint: Record<SensorStatus, string> = {
  off: 'Halte das Handy quer und aufrecht wie ein Lenkrad.',
  requesting: 'Erlaube den Zugriff auf die Bewegungssensoren.',
  waiting: 'Halte das Handy quer und bewege es leicht.',
  centering: 'Halte das Handy kurz ruhig, um die Lenkung zu zentrieren.',
  ready: 'Dreh das Handy nach links oder rechts. Halte Gas oder Bremse gedrückt.',
  denied: 'Der Sensorzugriff wurde verweigert. Prüfe die Website-Einstellungen deines Browsers.',
  unavailable: 'Keine Sensordaten empfangen. Prüfe, ob dein Browser Bewegungssensoren unterstützt und freigibt.',
}

export function PhoneWheel({ session, phase }: { session: LanSession; phase: RacePhase }) {
  const deck = useRef<HTMLElement>(null)
  const pedalPad = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<SensorStatus>('off')
  const [fullscreen, setFullscreen] = useState(false)
  const [lockFailed, setLockFailed] = useState(false)
  const fullscreenControl = useRef<ReturnType<typeof createRaceFullscreen> | undefined>(undefined)
  const releasePedals = useRef<(() => void) | undefined>(undefined)
  const sensor = useRef({ enabled: false, roll: undefined as number | undefined, center: undefined as number | undefined })

  useLayoutEffect(() => {
    const lifecycle = new AbortController()
    const { signal } = lifecycle
    const state = sensor.current
    const landscape = matchMedia('(orientation: landscape)')
    const screenMode = fullscreenControl.current = createRaceFullscreen(deck.current!, true)
    const idle: Controls = { steering: 0, gas: false, brake: false }
    let pedals = { gas: false, brake: false }
    let centerCandidate: number | undefined
    let centerTimer: number | undefined
    const reset = bindPedals(pedalPad.current!, () => state.center !== undefined && state.roll !== undefined,
      value => { pedals = value }, signal)
    releasePedals.current = reset

    function cancelCentering() {
      window.clearTimeout(centerTimer)
      centerCandidate = undefined
    }

    function neutralize() {
      cancelCentering()
      reset()
      state.roll = undefined
      session.sendWheelControls(idle)
    }

    window.addEventListener('deviceorientation', event => {
      if (!state.enabled || document.hidden || !landscape.matches) return
      const roll = wheelRoll(event.beta, event.gamma)
      state.roll = roll
      if (roll === undefined) {
        if (state.center !== undefined) neutralize()
        else if (centerCandidate !== undefined) {
          cancelCentering()
          setStatus('waiting')
        }
        return
      }
      if (state.center !== undefined) return
      if (centerCandidate === undefined || wheelSteering(roll, centerCandidate) !== 0) {
        window.clearTimeout(centerTimer)
        centerCandidate = roll
        setStatus('centering')
        // Some browsers send a new sample only when the phone moves.
        centerTimer = window.setTimeout(() => {
          if (document.hidden || !landscape.matches || state.roll === undefined) return
          state.center = state.roll
          centerCandidate = undefined
          setStatus('ready')
        }, centerHoldMs)
      }
    }, { signal })

    window.addEventListener('blur', neutralize, { signal })
    landscape.addEventListener('change', ({ matches }) => {
      if (!matches) {
        state.center = undefined
        neutralize()
      }
      if (state.enabled && state.center === undefined) setStatus('waiting')
    }, { signal })
    document.addEventListener('fullscreenchange', () => {
      setFullscreen(document.fullscreenElement === deck.current)
    }, { signal })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) neutralize()
    }, { signal })
    const timer = window.setInterval(() => {
      if (document.hidden || state.center === undefined || state.roll === undefined) {
        session.sendWheelControls(idle)
        return
      }
      session.sendWheelControls({ ...pedals, steering: wheelSteering(state.roll, state.center) })
    }, 33)

    return () => {
      lifecycle.abort()
      window.clearInterval(timer)
      neutralize()
      fullscreenControl.current = undefined
      releasePedals.current = undefined
      void screenMode.exit()
    }
  }, [session])

  useLayoutEffect(() => {
    if (status !== 'waiting') return
    const timer = window.setTimeout(() => {
      if (matchMedia('(orientation: landscape)').matches) {
        setStatus(current => current === 'waiting' ? 'unavailable' : current)
      }
    }, 4000)
    return () => window.clearTimeout(timer)
  }, [status])

  useLayoutEffect(() => {
    if (phase === 'paused') releasePedals.current?.()
  }, [phase])

  function enterFullscreen() {
    void fullscreenControl.current?.enter(locked => setLockFailed(!locked))
  }

  async function enable() {
    const api = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>
    }) | undefined
    if (!api) {
      setStatus('unavailable')
      return
    }
    setStatus('requesting')
    try {
      const permission = api.requestPermission?.()
      enterFullscreen()
      if (permission && await permission !== 'granted') {
        setStatus('denied')
        return
      }
    } catch {
      setStatus('denied')
      return
    }
    sensor.current.enabled = true
    session.sendWheelSensors()
    setStatus('waiting')
  }

  function recenter() {
    const state = sensor.current
    state.center = state.roll
    if (state.center === undefined) setStatus('waiting')
  }

  const ready = status === 'ready'
  const paused = phase === 'paused'
  return (
    <section className={styles.deck} ref={deck} aria-labelledby="lan-title">
      <div ref={pedalPad} className={styles.pedals} role="group" aria-label="Bremse und Gas" hidden={!ready}>
        <button type="button" data-key="ArrowDown" disabled={paused}>Bremse</button>
        <button type="button" data-key="ArrowUp" disabled={paused}>Gas</button>
      </div>
      {ready && (
        <button type="button" className={styles.pause} aria-label={paused ? 'Rennen fortsetzen' : 'Rennen pausieren'}
          disabled={!paused && !isDrivingPhase(phase)} onClick={() => session.sendWheelPause(!paused)}>
          <Icon name={paused ? 'play' : 'pause'} />
        </button>
      )}
      <header className={styles.toolbar}>
        <h1 id="lan-title" className={ready ? styles.srOnly : undefined}>Handy-Lenkrad</h1>
        {ready && <OutlineButton onClick={recenter}>Lenkrad zentrieren</OutlineButton>}
        {ready && !fullscreen && document.fullscreenEnabled && (
          <OutlineButton onClick={enterFullscreen} aria-label="Vollbild öffnen"><Icon name="fullscreen" /></OutlineButton>
        )}
        <OutlineButton onClick={() => void session.leave()} aria-label="Verbindung trennen"><Icon name="close" /></OutlineButton>
      </header>
      {!ready && (
        <div className={styles.setup}>
          <p role="status">{sensorHint[status]}</p>
          {status !== 'waiting' && status !== 'centering' && status !== 'requesting' && (
            <PrimaryButton onClick={() => void enable()}>Bewegungssteuerung aktivieren</PrimaryButton>
          )}
        </div>
      )}
      {lockFailed && <p className={styles.rotateHint} role="status">Dreh dein Handy ins Querformat.</p>}
    </section>
  )
}
