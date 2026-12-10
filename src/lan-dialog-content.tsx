import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties } from 'react'
import { isDrivingPhase, isTrackId, riderSlots, tracks } from './game-config'
import { isWheelInvitation } from './lan-peer'
import { minimumPlayers, type Lobby } from './lan-protocol'
import type { LanSession } from './lan-session'
import { canInviteLanRider, canStartLanRace, pairingError, type LanView, type PairingRole, type PairingState } from './lan-view'
import { scanQrCode } from './qr-camera'
import { PhoneWheel } from './phone-wheel'
import { OutlineButton, PlainButton, PlayButton, PrimaryButton } from './ui/buttons'
import { DialogHeading } from './ui/dialog'
import { RaceActions } from './ui/race-actions'
import type { ViewStore } from './view-store'
import styles from './lan-dialog.module.css'

type CodeScreen =
  | { kind: 'showing' | 'manual-copy' }
  | { kind: 'scanning'; preview: boolean }
  | { kind: 'entry'; error?: string }

type QrStatus = 'pending' | 'ready' | 'too-large'

const initialStatus = 'Spielt mit 2–4 Fahrern im selben WLAN oder LAN.'
const unsupported = 'Öffne das Spiel über HTTPS oder localhost in einem Browser mit WebRTC-Unterstützung.'
const acceptInvitation = 'Tippe auf „Spiel beitreten“, um die Einladung anzunehmen.'

function lobbyStatus(lobby: Lobby) {
  const { phase, players, slot, host } = lobby
  const message = isDrivingPhase(phase) ? 'Das Rennen läuft noch.'
    : players.length < minimumPlayers ? 'Lade jemanden ein, um zu starten.'
    : slot === host ? 'Wähle die Strecke und starte das Rennen.'
    : 'Du bist verbunden. Der Gastgeber startet das Rennen.'
  return `${players.length} von ${riderSlots.length} Fahrerplätzen belegt. ${message}`
}

type PairingScreenState = Exclude<PairingState, { phase: 'menu' | 'lobby' | 'wheel' }>

type SessionLookup = () => LanSession | undefined

function PairingChoice({ label, children, ...props }: Pick<ComponentProps<'button'>, 'id' | 'hidden' | 'onClick' | 'children'> & {
  label: string
}) {
  return <button {...props} type="button" className={styles.roleChoice}><strong>{label}</strong><span>{children}</span></button>
}

export default function LanDialogContent({ store, getSession }: { store: ViewStore<LanView>; getSession: SessionLookup }) {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const { pairing, lobby, invitation, guestOnly } = view
  const { phase } = pairing
  if (phase === 'wheel') {
    const session = getSession()
    if (!session) return null
    if (pairing.role === 'guest') return <PhoneWheel session={session} phase={view.wheelPhase} />
    return (
      <>
        <DialogHeading id="lan-title" title="Handy verbunden" />
        <p className={styles.lanStatus} role="status">
          {view.wheelPhase === 'paused'
            ? 'Aktiviere die Bewegungssteuerung auf deinem Handy. Danach kannst du das Rennen fortsetzen.'
            : 'Aktiviere die Bewegungssteuerung auf deinem Handy und starte hier ein Einzelrennen.'}
        </p>
        <OutlineButton onClick={() => session.closeWheelDialog()}>
          {view.wheelPhase === 'paused' ? 'Zurück zum Rennen' : 'Zur Streckenauswahl'}
        </OutlineButton>
      </>
    )
  }
  if (phase !== 'menu' && phase !== 'lobby') {
    return <PairingScreen key={view.pairingRevision} state={pairing} supported={view.supported} getSession={getSession} />
  }

  if (view.controllerOnly && !invitation) {
    return (
      <>
        <DialogHeading id="lan-title" title="Handy-Lenkrad" />
        <p className={styles.lanStatus} role="status">{view.status} Scanne auf dem Spielbildschirm einen neuen QR-Code.</p>
      </>
    )
  }
  const canStart = canStartLanRace(lobby)
  const wheelInvite = !!invitation && isWheelInvitation(invitation)
  const status = !view.supported ? unsupported : view.status ??
    (wheelInvite ? 'Verbinde dieses Gerät als Lenkrad mit dem Spielbildschirm.'
      : invitation ? acceptInvitation : lobby ? lobbyStatus(lobby)
        : guestOnly ? 'Öffne eine Einladung vom Gastgeber.' : initialStatus)

  return (
    <>
      <DialogHeading id="lan-title" title={wheelInvite ? 'Handy-Lenkrad verbinden' : phase === 'menu' ? 'LAN-Multiplayer' : 'Rennlobby'} />
      <p id="lan-status" className={styles.lanStatus} role="status">{status}</p>
      <ul id="lan-roster" className={styles.lanRoster} aria-label="Verbundene Fahrer" hidden={!lobby}>
        {lobby?.players.map(slot => (
          <li key={slot} style={{ '--rider-color': riderSlots[slot]?.color } as CSSProperties}>
            {slot === lobby.host ? 'Gastgeber' : `Fahrer ${slot + 1}`}{slot === lobby.slot && ' (du)'}
          </li>
        ))}
      </ul>
      <div id="lan-pairing" className={styles.lanPairing} hidden={!view.supported}>
        {phase === 'menu' && (
          <div id="pair-menu" className={styles.pairMenu}>
            {!guestOnly && !invitation && (
              <PairingChoice id="pair-host" label="Spiel erstellen" onClick={() => getSession()?.pairing.hostGame()}>
                Freunde einladen und die Strecke wählen
              </PairingChoice>
            )}
            <PairingChoice id="pair-join" label={wheelInvite ? 'Als Lenkrad verbinden' : guestOnly && !invitation ? 'Einladung öffnen' : 'Spiel beitreten'}
              onClick={() => getSession()?.joinFromButton()}>
              {wheelInvite ? 'Antwortcode für den Spielbildschirm erstellen'
                : invitation ? 'Antwortcode für den Gastgeber erstellen' : 'Eine Einladung scannen oder öffnen'}
            </PairingChoice>
          </div>
        )}
        {canInviteLanRider(view) && (
          <OutlineButton id="pair-invite" onClick={() => getSession()?.inviteRider()}>
            Fahrer einladen
          </OutlineButton>
        )}
      </div>
      <label id="lan-track-label" className={styles.lanTrackLabel} hidden={!canStart}>Strecke
        <select id="lan-track" className={styles.lanTrack} value={view.track} onChange={event => {
          const track = event.currentTarget.value
          if (isTrackId(track)) getSession()?.chooseTrack(track)
        }}>
          {tracks.map(track => <option key={track.id} value={track.id}>{track.name}</option>)}
        </select>
      </label>
      <RaceActions>
        <PlayButton id="lan-start" hidden={!canStart} disabled={!canStart || view.starting}
          onClick={() => void getSession()?.start()}>
          Rennen starten
        </PlayButton>
      </RaceActions>
    </>
  )
}

const PairingScreen = memo(function PairingScreen({ state, supported, getSession }: {
  state: PairingScreenState
  supported: boolean
  getSession: SessionLookup
}) {
  const [screen, setScreen] = useState<CodeScreen>(() => state.phase === 'guest-entry' && state.error
    ? { kind: 'entry', error: state.error }
    : { kind: 'showing' })
  const [busy, setBusy] = useState(false)
  const [qrStatus, setQrStatus] = useState<QrStatus>('pending')
  const [copied, setCopied] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const alternatives = useRef<HTMLDetailsElement>(null)
  const scanner = useRef<AbortController>(null)
  const request = useRef<AbortController>(null)

  const { phase } = state
  const text = phase === 'code' ? state.text : undefined
  const qrText = phase === 'code' && state.role === 'guest' ? state.qrText : text
  const isHost = 'role' in state && state.role === 'host'
  const canReadCode = phase === 'guest-entry' || (phase === 'code' && isHost)
  const manualCopy = screen.kind === 'manual-copy'
  const entering = screen.kind === 'entry'
  const scanning = screen.kind === 'scanning'
  const error = entering ? screen.error : phase === 'invite-error' ? state.error
    : qrStatus === 'too-large' ? 'Dieser Code ist zu groß für einen QR-Code. Kopiere ihn und teile ihn mit deinem Mitspieler.' : undefined

  useLayoutEffect(() => () => {
    scanner.current?.abort()
    request.current?.abort()
  }, [])

  useEffect(() => {
    if (!qrText) return
    let obsolete = false
    async function drawQr(code: string) {
      try {
        const { toCanvas } = await import('qrcode')
        const node = canvas.current
        if (obsolete || !node) return
        const data = isHost ? code : [{ data: code, mode: 'alphanumeric' as const }]
        await toCanvas(node, data, { errorCorrectionLevel: 'L', margin: 4, scale: 5 })
        if (obsolete) return
        node.style.removeProperty('width')
        node.style.removeProperty('height')
        setQrStatus('ready')
      } catch {
        if (obsolete) return
        if (alternatives.current) alternatives.current.open = true
        setQrStatus('too-large')
      }
    }
    void drawQr(qrText)
    return () => { obsolete = true }
  }, [isHost, qrText])

  useLayoutEffect(() => {
    if (!entering && !manualCopy) return
    field.current?.focus()
    if (manualCopy) field.current?.select()
  }, [entering, manualCopy])

  function stopScanning() {
    scanner.current?.abort()
    scanner.current = null
  }

  function changeScreen(next: CodeScreen) {
    stopScanning()
    setScreen(next)
  }

  async function submit(value: string) {
    if (request.current) return
    const session = getSession()
    if (!session) return
    stopScanning()
    setScreen(before => before.kind === 'scanning' && before.preview ? { kind: 'scanning', preview: false } : before)
    const current = new AbortController()
    request.current = current
    setBusy(true)
    try {
      if (isHost) await session.pairing.accept(value)
      else await session.join(value)
    } catch (failure) {
      if (current.signal.aborted) return
      setScreen({ kind: 'entry', error: pairingError(failure) })
    } finally {
      if (!current.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }

  async function scan() {
    const node = video.current
    if (!node || request.current || scanner.current) return
    setScreen({ kind: 'scanning', preview: false })
    const current = new AbortController()
    scanner.current = current
    try {
      const code = await scanQrCode(node, current.signal, () => setScreen({ kind: 'scanning', preview: true }))
      if (!current.signal.aborted) void submit(code)
    } catch {
      if (current.signal.aborted) return
      changeScreen({
        kind: 'entry',
        error: isHost
          ? 'Kamera nicht verfügbar. Bitte deinen Gast, die Antwort zu kopieren und dir zu schicken.'
          : 'Kamera nicht verfügbar. Bitte den Gastgeber, dir den Einladungslink zu schicken.',
      })
    }
  }

  async function copy() {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      changeScreen({ kind: 'manual-copy' })
    }
  }

  const presentation = describePairing(state, screen)
  return (
    <>
      <p className={styles.pairStep} id="pair-step">{presentation.step}</p>
      <DialogHeading id="lan-title" title={presentation.title} />
      <div id="lan-pairing" className={styles.lanPairing} hidden={!supported}>
        <section id="pair-panel" aria-label="Geräte verbinden">
          <p id="pair-hint" className={styles.pairHint} role="status">{error ?? presentation.hint}</p>
          <canvas id="pair-qr" className={styles.pairQr} ref={canvas} role="img" hidden={!text || qrStatus !== 'ready' || scanning || entering}
            aria-label={isHost ? 'QR-Code mit Einladungslink' : 'QR-Code mit Antwort'} />
          <video id="pair-camera" className={styles.pairCamera} ref={video} muted playsInline hidden={!scanning || !screen.preview} aria-label="Kameravorschau" />
          <RaceActions>
            <PrimaryButton id="pair-scan" className={styles.pairScan} hidden={!canReadCode}
              disabled={busy || scanning} onClick={() => void scan()}>
              {isHost ? 'Antwort scannen' : 'Einladung scannen'}
            </PrimaryButton>
          </RaceActions>
          <details id="pair-alternative" className={styles.pairAlternative} ref={alternatives} hidden={!text && !canReadCode}>
            <summary>Ohne Kamera verbinden</summary>
            <RaceActions>
              <OutlineButton id="pair-copy" hidden={!text} disabled={busy} onClick={() => void copy()}>
                {copied ? 'Kopiert' : isHost ? 'Link kopieren' : 'Antwort kopieren'}
              </OutlineButton>
              <OutlineButton id="pair-paste" hidden={!canReadCode}
                disabled={busy} onClick={() => changeScreen({ kind: 'entry' })}>
                {isHost ? 'Antwort einfügen' : 'Einladungslink einfügen'}
              </OutlineButton>
            </RaceActions>
          </details>
          <label id="pair-entry" className={styles.pairEntry} hidden={!entering && !manualCopy}>
            <span>{manualCopy ? isHost ? 'Einladungslink zum Kopieren' : 'Antwort zum Kopieren' : isHost ? 'Antwort des Gastes' : 'Einladungslink'}</span>
            <textarea key={manualCopy ? 'copy' : 'entry'} ref={field} rows={2} spellCheck={false} autoCapitalize="off"
              readOnly={manualCopy} defaultValue={manualCopy ? text : ''} />
          </label>
          <OutlineButton id="pair-submit" hidden={!entering} disabled={busy}
            onClick={() => void submit(field.current?.value ?? '')}>
            {isHost ? 'Antwort bestätigen' : 'Einladung öffnen'}
          </OutlineButton>
          <PlainButton id="pair-back" className={styles.pairBack} hidden={!isHost || !text || (!scanning && !entering)} disabled={busy}
            onClick={() => changeScreen({ kind: 'showing' })}>
            Einladung erneut zeigen
          </PlainButton>
        </section>
      </div>
    </>
  )
})

function describePairing(state: PairingScreenState, screen: CodeScreen): { title: string; step?: string; hint?: string } {
  if (state.phase === 'invite-error') return { title: 'Einladung beendet' }
  if (state.phase === 'connecting') return { title: 'Gast verbinden', hint: 'Antwort erhalten. Die Lobby öffnet sich automatisch …' }
  if (state.phase === 'preparing') {
    return state.role === 'host'
      ? { title: 'Gast einladen', step: pairingStep('host', 1), hint: 'Einladung wird erstellt …' }
      : { title: 'Antwort vorbereiten', hint: 'Dein Antwortcode wird erstellt …' }
  }

  const host = state.phase === 'code' && state.role === 'host'
  if (screen.kind === 'scanning') {
    return {
      title: host ? 'Antwort scannen' : 'Einladung scannen',
      step: host ? pairingStep('host', 2) : pairingStep('guest', 1),
      hint: !screen.preview ? 'Erlaube den Kamerazugriff, um den QR-Code zu scannen.' : host
        ? 'Halte den ganzen Antwortcode möglichst groß und ruhig ins Kamerabild.'
        : 'Richte die Kamera auf den Einladungscode des Gastgebers.',
    }
  }
  if (screen.kind === 'entry') {
    return {
      title: host ? 'Antwort einfügen' : 'Einladung öffnen',
      step: host ? pairingStep('host', 2) : pairingStep('guest', 1),
      hint: host ? 'Füge die kopierte Antwort deines Gastes ein.' : 'Füge den Link vom Gastgeber ein.',
    }
  }
  if (state.phase === 'guest-entry') {
    return { title: 'Einladung öffnen', step: pairingStep('guest', 1), hint: 'Scanne den QR-Code auf dem Bildschirm des Gastgebers.' }
  }
  if (state.phase === 'code' && state.role === 'host' && isWheelInvitation(state.text)) {
    return {
      title: 'Handy als Lenkrad verbinden', step: pairingStep('host', 1),
      hint: 'Scanne den QR-Code mit deinem Handy und öffne den Link. Scanne danach den Antwortcode vom Handy.',
    }
  }
  return host ? {
    title: 'Einladung zeigen', step: pairingStep('host', 1),
    hint: 'Dein Gast scannt diesen Code mit der Handykamera. Sobald sein Antwortcode erscheint, tippe auf „Antwort scannen“.',
  } : {
    title: 'Antwort zeigen', step: pairingStep('guest', 2),
    hint: 'Der Gastgeber scannt diesen Code mit „Antwort scannen“. Danach öffnet sich eure Lobby automatisch.',
  }
}

function pairingStep(role: PairingRole, step: number) {
  return `${role === 'host' ? 'Gastgeber' : 'Gast'} · Schritt ${step} von 2`
}
