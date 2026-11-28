import { LanPeer, readInvite } from './lan-peer'
import { LanHost } from './lan-host'
import type { ClientMessage, Lobby, ServerMessage } from './lan-protocol'
import { colors, isDrivingPhase } from './simulation'

export const pairingMarkup = `
  <div id="lan-pairing">
    <div id="pair-menu">
      <button class="role-choice" id="pair-host"><strong>Spiel erstellen</strong><span>Freunde einladen und die Strecke wählen</span></button>
      <button class="role-choice" id="pair-join"><strong>Spiel beitreten</strong><span>Eine Einladung scannen oder öffnen</span></button>
    </div>
    <button class="outline-button" id="pair-invite" hidden>Fahrer einladen</button>
    <section id="pair-panel" hidden aria-label="Geräte verbinden">
      <p id="pair-hint" role="status"></p>
      <canvas id="pair-qr" role="img" hidden></canvas>
      <video id="pair-camera" muted playsinline hidden aria-label="Kameravorschau"></video>
      <div class="race-actions">
        <button class="primary-button" id="pair-scan" hidden>Antwort scannen</button>
      </div>
      <details id="pair-alternative" hidden>
        <summary>Ohne Kamera verbinden</summary>
        <div class="race-actions">
          <button class="outline-button" id="pair-copy" hidden></button>
          <button class="outline-button" id="pair-paste" hidden>Antwort einfügen</button>
        </div>
      </details>
      <label id="pair-entry" hidden><span></span><textarea rows="2" spellcheck="false" autocapitalize="off"></textarea></label>
      <button class="outline-button" id="pair-submit" hidden>Verbinden</button>
      <button class="plain-button" id="pair-back" hidden>Einladung erneut zeigen</button>
    </section>
  </div>`

const get = <E extends HTMLElement>(id: string) => document.getElementById('pair-' + id) as E
const lanFailure = 'Verbindung fehlgeschlagen. Verwende dasselbe LAN ohne Gäste-Isolation, erlaube den lokalen Netzwerkzugriff und erstelle eine neue Einladung.'
const errorText = (error: unknown) => error instanceof Error ? error.message : lanFailure

export class LanPairing {
  private title = document.getElementById('lan-title')!
  private step = get('step')
  private alternative = get<HTMLDetailsElement>('alternative')
  private menu = get('menu')
  private invite = get<HTMLButtonElement>('invite')
  private panel = get('panel')
  private hint = get('hint')
  private qr = get<HTMLCanvasElement>('qr')
  private camera = get<HTMLVideoElement>('camera')
  private copy = get<HTMLButtonElement>('copy')
  private scan = get<HTMLButtonElement>('scan')
  private paste = get<HTMLButtonElement>('paste')
  private entry = get('entry')
  private field = this.entry.querySelector('textarea')!
  private submit = get<HTMLButtonElement>('submit')
  private cancel = get('cancel')
  private back = get<HTMLButtonElement>('back')
  private host?: LanHost
  private guest?: LanPeer
  private pending?: LanPeer
  private riders = new Set<LanPeer>()
  private shareText = ''
  private cameraRun = 0
  private canInvite = false
  private receive: (message: ServerMessage) => void
  private failed: (reason: string) => void

  constructor(receive: (message: ServerMessage) => void, failed: (reason: string) => void) {
    this.receive = receive
    this.failed = failed
    get('host').onclick = () => {
      this.host = new LanHost()
      this.menu.hidden = true
      this.host.add(receive)
      void this.createInvite()
    }
    get('join').onclick = () => {
      this.menu.hidden = true
      this.guestEntry()
    }
    this.invite.onclick = () => void this.createInvite()
    this.cancel.onclick = () => this.clearPending()
    this.copy.onclick = async () => {
      const value = this.shareText
      try {
        await navigator.clipboard.writeText(value)
        if (this.shareText === value) this.copy.textContent = 'Kopiert'
      } catch {
        if (this.shareText !== value) return
        this.showEntry(this.host ? 'Einladungslink zum Kopieren' : 'Antwort zum Kopieren', value)
      }
    }
    this.back.onclick = () => {
      if (!this.pending || !this.host) return
      const text = this.shareText
      this.hidePanel()
      this.panel.hidden = this.cancel.hidden = false
      void this.showCode(this.pending, text, true)
    }
    this.paste.onclick = () => {
      this.back.hidden = !this.host
      if (this.host) {
        this.title.textContent = 'Antwort einfügen'
        this.step.textContent = 'Gastgeber · Schritt 2 von 2'
      }
      this.stopCamera()
      this.qr.hidden = true
      this.hint.textContent = this.host ? 'Füge die kopierte Antwort deines Gastes ein.' : 'Füge den Link vom Gastgeber ein.'
      this.showEntry(this.host ? 'Antwort des Gastes' : 'Einladungslink')
    }
    this.scan.onclick = () => void this.scanCode()
    this.submit.onclick = () => {
      if (this.host) void this.accept(this.field.value)
      else void this.join(this.field.value)
    }
  }

  lobby(message: Lobby) {
    this.canInvite = !!this.host && message.players.length < colors.length && !isDrivingPhase(message.phase)
    this.invite.hidden = !this.canInvite || !!this.pending
    if (this.guest) this.hidePanel()
    if (this.panel.hidden) this.title.textContent = 'Rennlobby'
  }

  send(message: ClientMessage) {
    if (this.host) {
      if (message.type === 'start') this.clearPending()
      this.host.receive(0, message)
    } else this.guest?.send(message)
  }

  close() {
    this.canInvite = false
    this.clearPending()
    this.guest?.close()
    this.guest = undefined
    for (const peer of this.riders) peer.close()
    this.riders.clear()
    this.host?.close()
    this.host = undefined
    this.menu.hidden = false
    this.title.textContent = 'LAN-Multiplayer'
  }

  async join(text: string) {
    if (this.pending || this.guest || this.host) return
    this.menu.hidden = true
    this.panel.hidden = false
    let peer: LanPeer | undefined
    try {
      const { id, offer } = readInvite(text)
      peer = new LanPeer({
        open: () => {
          if (this.pending !== peer) return
          this.guest = peer
          this.pending = undefined
          this.hidePanel()
        },
        message: data => {
          const message: ServerMessage = JSON.parse(data)
          this.receive(message)
        },
        lost: () => this.failed(this.guest ? 'Die Verbindung zum Gastgeber wurde beendet.' : 'Verbindung nicht zustande gekommen. Prüfe das lokale Netzwerk und lass dir eine neue Einladung zeigen.'),
      }, id)
      this.pending = peer
      this.hidePanel()
      this.panel.hidden = false
      this.title.textContent = 'Antwort vorbereiten'
      this.hint.textContent = 'Dein Antwortcode wird erstellt …'
      const reply = await peer.reply(offer)
      if (this.pending !== peer) return
      await this.showCode(peer, reply, false)
    } catch (error) {
      if (this.pending !== peer) return
      this.clearPending()
      this.guestEntry()
      this.hint.textContent = errorText(error)
      this.showEntry('Einladungslink')
    }
  }

  private guestEntry() {
    this.panel.hidden = this.scan.hidden = this.alternative.hidden = this.paste.hidden = false
    this.title.textContent = 'Einladung öffnen'
    this.step.textContent = 'Gast · Schritt 1 von 2'
    this.hint.textContent = 'Scanne den QR-Code auf dem Bildschirm des Gastgebers.'
    this.scan.textContent = 'Einladung scannen'
    this.paste.textContent = 'Einladungslink einfügen'
  }

  private async createInvite() {
    const host = this.host
    if (!host || !this.canInvite || this.pending) return
    this.invite.hidden = true
    this.panel.hidden = this.cancel.hidden = false
    this.title.textContent = 'Gast einladen'
    this.step.textContent = 'Gastgeber · Schritt 1 von 2'
    this.hint.textContent = 'Einladung wird erstellt …'
    let slot: number | undefined
    let peer: LanPeer | undefined
    try {
      const rider = new LanPeer({
        open: () => {
          if (this.pending !== rider) return
          this.pending = undefined
          this.hidePanel()
          this.riders.add(rider)
          slot = host.add(message => rider.send(message))
        },
        message: data => {
          if (slot === undefined || data.length > 1024) return
          try { host.receive(slot, JSON.parse(data)) } catch { /* Ignore malformed controls. */ }
        },
        lost: () => {
          if (slot !== undefined) {
            this.riders.delete(rider)
            host.remove(slot)
          } else if (this.pending === rider) this.inviteError(lanFailure)
        },
      })
      this.pending = peer = rider
      const url = await rider.invite()
      if (this.pending === rider) await this.showCode(rider, url, true)
    } catch (error) {
      if (this.pending === peer) this.inviteError(errorText(error))
    }
  }

  private inviteError(message: string) {
    this.clearPending()
    this.panel.hidden = false
    this.title.textContent = 'Einladung beendet'
    this.cancel.hidden = false
    this.hint.textContent = message
  }

  private async showCode(peer: LanPeer, text: string, isHost: boolean) {
    this.shareText = text
    this.copy.textContent = isHost ? 'Link kopieren' : 'Antwort kopieren'
    this.copy.hidden = this.alternative.hidden = false
    this.scan.hidden = this.paste.hidden = !isHost
    this.scan.textContent = 'Antwort scannen'
    this.paste.textContent = 'Antwort einfügen'
    this.title.textContent = isHost ? 'Einladung zeigen' : 'Antwort zeigen'
    this.step.textContent = isHost ? 'Gastgeber · Schritt 1 von 2' : 'Gast · Schritt 2 von 2'
    this.hint.textContent = isHost
      ? 'Dein Gast scannt diesen Code mit der Handykamera. Sobald sein Antwortcode erscheint, tippe auf „Antwort scannen“.'
      : 'Der Gastgeber scannt diesen Code mit „Antwort scannen“. Danach öffnet sich eure Lobby automatisch.'
    try {
      const { toCanvas } = await import('qrcode')
      if (this.pending !== peer) return
      await toCanvas(this.qr, text, { errorCorrectionLevel: 'L', margin: 4, scale: 5 })
      if (this.pending !== peer) return
      this.qr.style.removeProperty('width')
      this.qr.style.removeProperty('height')
      this.qr.setAttribute('aria-label', isHost ? 'QR-Code mit Einladungslink' : 'QR-Code mit Antwort')
      this.qr.hidden = false
    } catch {
      if (this.pending === peer) {
        this.alternative.open = true
        this.hint.textContent = 'Dieser Code ist zu groß für einen QR-Code. Kopiere ihn und teile ihn mit deinem Mitspieler.'
      }
    }
  }

  private async accept(text: string) {
    const peer = this.pending
    if (!peer || this.submit.disabled) return
    this.stopCamera()
    this.submit.disabled = this.scan.disabled = true
    try {
      await peer.accept(text)
      if (this.pending !== peer) return
      this.hidePanel()
      this.panel.hidden = this.cancel.hidden = false
      this.title.textContent = 'Gast verbinden'
      this.hint.textContent = 'Antwort erhalten. Die Lobby öffnet sich automatisch …'
    } catch (error) {
      if (this.pending !== peer) return
      this.hint.textContent = errorText(error)
      this.showEntry('Antwort des Gastes')
    } finally {
      if (this.pending === peer) this.submit.disabled = this.scan.disabled = false
    }
  }

  private async scanCode() {
    this.stopCamera()
    const run = this.cameraRun
    const isHost = !!this.host
    this.back.hidden = !isHost
    this.title.textContent = isHost ? 'Antwort scannen' : 'Einladung scannen'
    this.step.textContent = isHost ? 'Gastgeber · Schritt 2 von 2' : 'Gast · Schritt 1 von 2'
    this.qr.hidden = true
    this.hint.textContent = 'Erlaube den Kamerazugriff, um den QR-Code zu scannen.'
    this.entry.hidden = this.submit.hidden = true
    this.scan.disabled = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
      if (run !== this.cameraRun) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      this.camera.srcObject = stream
      this.camera.hidden = false
      this.qr.hidden = true
      this.hint.textContent = isHost ? 'Richte die Kamera auf den Antwortcode deines Gastes.' : 'Richte die Kamera auf den Einladungscode des Gastgebers.'
      await this.camera.play()
      const { default: jsQR } = await import('jsqr')
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const read = () => {
        if (run !== this.cameraRun) return
        if (this.camera.readyState >= 2 && this.camera.videoWidth) {
          canvas.width = this.camera.videoWidth
          canvas.height = this.camera.videoHeight
          ctx.drawImage(this.camera, 0, 0)
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const code = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })
          if (code) {
            this.stopCamera()
            if (isHost) void this.accept(code.data)
            else void this.join(code.data)
            return
          }
        }
        window.setTimeout(read, 160)
      }
      read()
    } catch {
      if (run !== this.cameraRun) return
      this.stopCamera()
      this.hint.textContent = isHost
        ? 'Kamera nicht verfügbar. Bitte deinen Gast, die Antwort zu kopieren und dir zu schicken.'
        : 'Kamera nicht verfügbar. Bitte den Gastgeber, dir den Einladungslink zu schicken.'
      this.showEntry(isHost ? 'Antwort des Gastes' : 'Einladungslink')
    }
  }

  private showEntry(label: string, value?: string) {
    this.entry.querySelector('span')!.textContent = label
    this.field.readOnly = value !== undefined
    this.field.value = value ?? ''
    this.entry.hidden = false
    this.submit.hidden = this.field.readOnly
    this.submit.textContent = this.host ? 'Antwort bestätigen' : 'Einladung öffnen'
    this.field.focus()
    if (this.field.readOnly) this.field.select()
  }

  private stopCamera() {
    this.cameraRun++
    const stream = this.camera.srcObject as MediaStream | null
    stream?.getTracks().forEach(track => track.stop())
    this.camera.srcObject = null
    this.camera.hidden = true
    this.scan.disabled = false
  }

  private hidePanel() {
    this.stopCamera()
    this.shareText = this.field.value = ''
    this.alternative.open = false
    this.alternative.hidden = true
    this.step.textContent = ''
    this.panel.hidden = this.qr.hidden = this.copy.hidden = this.scan.hidden = this.paste.hidden = true
    this.entry.hidden = this.submit.hidden = this.cancel.hidden = this.back.hidden = true
    this.submit.disabled = false
  }

  private clearPending() {
    this.pending?.close()
    this.pending = undefined
    this.hidePanel()
    this.invite.hidden = !this.canInvite
    if (this.host) this.title.textContent = 'Rennlobby'
  }
}
