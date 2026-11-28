import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { colors, isDrivingPhase, tracks } from './game-config'
import { minimumPlayers, type Lobby } from './lan-protocol'
import type { LanSession } from './lan-session'
import { canInviteLanRider, canStartLanRace, pairingError, type LanView, type PairingRole, type PairingState } from './lan-view'
import { scanQrCode } from './qr-camera'
import { Icon } from './ui'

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
  return `${players.length} von ${colors.length} Fahrerplätzen belegt. ${message}`
}

export default function LanDialogContent({ view, getSession }: { view: LanView; getSession: () => LanSession | undefined }) {
  const { pairing: state, lobby, invitation } = view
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
    if (!text) return
    let obsolete = false
    async function drawQr(code: string) {
      try {
        const { toCanvas } = await import('qrcode')
        const node = canvas.current
        if (obsolete || !node) return
        await toCanvas(node, code, { errorCorrectionLevel: 'L', margin: 4, scale: 5 })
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
    void drawQr(text)
    return () => { obsolete = true }
  }, [text])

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
    const pairing = getSession()?.pairing
    if (!pairing) return
    stopScanning()
    setScreen(before => before.kind === 'scanning' ? { kind: 'scanning', preview: false } : before)
    const current = new AbortController()
    request.current = current
    setBusy(true)
    try {
      if (isHost) await pairing.accept(value)
      else await pairing.join(value)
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
  const canStart = !presentation && canStartLanRace(lobby)
  const status = !view.supported ? unsupported : view.status ??
    (invitation ? acceptInvitation : lobby ? lobbyStatus(lobby) : initialStatus)
  return (
    <>
      <p className="pair-step" id="pair-step">{presentation?.step}</p>
      <div className="dialog-heading">
        <h2 id="lan-title">{presentation?.title ?? (phase === 'menu' ? 'LAN-Multiplayer' : 'Rennlobby')}</h2>
      </div>
      <p id="lan-status" role="status" hidden={!!presentation}>{status}</p>
      <ul id="lan-roster" aria-label="Verbundene Fahrer" hidden={!lobby || !!presentation}>
        {lobby?.players.map(slot => (
          <li key={slot} style={{ '--rider-color': colors[slot] } as CSSProperties}>
            {slot === lobby.host ? 'Gastgeber' : `Fahrer ${slot + 1}`}{slot === lobby.slot && ' (du)'}
          </li>
        ))}
      </ul>
      <div id="lan-pairing" hidden={!view.supported}>
        <div id="pair-menu" hidden={phase !== 'menu'}>
          <button type="button" className="role-choice" id="pair-host" hidden={!!invitation} onClick={() => getSession()?.pairing.hostGame()}>
            <strong>Spiel erstellen</strong><span>Freunde einladen und die Strecke wählen</span>
          </button>
          <button type="button" className="role-choice" id="pair-join" onClick={() => void getSession()?.joinFromButton()}>
            <strong>Spiel beitreten</strong><span>Eine Einladung scannen oder öffnen</span>
          </button>
        </div>
        <button type="button" className="outline-button" id="pair-invite" hidden={!canInviteLanRider(view)} onClick={() => getSession()?.inviteRider()}>
          Fahrer einladen
        </button>
        <section id="pair-panel" hidden={!presentation} aria-label="Geräte verbinden">
          <p id="pair-hint" role="status">{error ?? presentation?.hint}</p>
          <canvas id="pair-qr" ref={canvas} role="img" hidden={!text || qrStatus !== 'ready' || scanning || entering}
            aria-label={isHost ? 'QR-Code mit Einladungslink' : 'QR-Code mit Antwort'} />
          <video id="pair-camera" ref={video} muted playsInline hidden={!scanning || !screen.preview} aria-label="Kameravorschau" />
          <div className="race-actions">
            <button type="button" className="primary-button" id="pair-scan" hidden={!canReadCode}
              disabled={busy || scanning} onClick={() => void scan()}>
              {isHost ? 'Antwort scannen' : 'Einladung scannen'}
            </button>
          </div>
          <details id="pair-alternative" ref={alternatives} hidden={!text && !canReadCode}>
            <summary>Ohne Kamera verbinden</summary>
            <div className="race-actions">
              <button type="button" className="outline-button" id="pair-copy" hidden={!text} disabled={busy} onClick={() => void copy()}>
                {copied ? 'Kopiert' : isHost ? 'Link kopieren' : 'Antwort kopieren'}
              </button>
              <button type="button" className="outline-button" id="pair-paste" hidden={!canReadCode}
                disabled={busy} onClick={() => changeScreen({ kind: 'entry' })}>
                {isHost ? 'Antwort einfügen' : 'Einladungslink einfügen'}
              </button>
            </div>
          </details>
          <label id="pair-entry" hidden={!entering && !manualCopy}>
            <span>{manualCopy ? isHost ? 'Einladungslink zum Kopieren' : 'Antwort zum Kopieren' : isHost ? 'Antwort des Gastes' : 'Einladungslink'}</span>
            <textarea key={manualCopy ? 'copy' : 'entry'} ref={field} rows={2} spellCheck={false} autoCapitalize="off"
              readOnly={manualCopy} defaultValue={manualCopy ? text : ''} />
          </label>
          <button type="button" className="outline-button" id="pair-submit" hidden={!entering} disabled={busy}
            onClick={() => void submit(field.current?.value ?? '')}>
            {isHost ? 'Antwort bestätigen' : 'Einladung öffnen'}
          </button>
          <button type="button" className="plain-button" id="pair-back" hidden={!isHost || !text || (!scanning && !entering)} disabled={busy}
            onClick={() => changeScreen({ kind: 'showing' })}>
            Einladung erneut zeigen
          </button>
        </section>
      </div>
      <label id="lan-track-label" hidden={!canStart}>Strecke
        <select id="lan-track" value={view.track} onChange={event => getSession()?.chooseTrack(Number(event.currentTarget.value))}>
          {tracks.map((track, index) => <option key={track.id} value={index}>{track.name}</option>)}
        </select>
      </label>
      <div className="race-actions">
        <button type="button" className="primary-button" id="lan-start" hidden={!canStart} disabled={!canStart || view.starting}
          onClick={() => void getSession()?.start()}>
          <Icon name="play" /> Rennen starten
        </button>
      </div>
    </>
  )
}

function describePairing(state: PairingState, screen: CodeScreen): { title: string; step?: string; hint?: string } | undefined {
  if (state.phase === 'menu' || state.phase === 'lobby') return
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
        ? 'Richte die Kamera auf den Antwortcode deines Gastes.'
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
