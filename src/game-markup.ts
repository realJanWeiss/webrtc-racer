import { pairingMarkup } from './lan-pairing'
import { tracks } from './route'
import { colors, laps } from './simulation'
import { digits, icons } from './ui'

export const gameMarkup = `
  <header class="topbar">
    <div class="topbar-inner">
      <img class="brand" src="${import.meta.env.BASE_URL}webrtc-racer.svg" width="246" height="44" alt="WebRTC racer" />
      <button type="button" class="outline-button" id="help">${icons.keyboard}<span>Steuerung</span></button>
    </div>
  </header>
  <main>
    <section class="stage" aria-label="Motorradrennen" data-phase="ready">
      <canvas id="world" aria-label="3D-Ansicht des Rennens"></canvas>
      <div class="screen-shade"></div>
      <div class="hud">
        <div class="race-stats">
          <div class="stat"><span>POSITION</span><div><strong id="position">03</strong><small id="rider-count"> / ${digits(colors.length)}</small></div></div>
          <div class="stat"><span>RUNDE</span><div><strong id="lap">01</strong><small> / ${digits(laps)}</small></div></div>
        </div>
        <div class="map-box">
          <canvas id="map" width="222" height="144" aria-label="Streckenkarte"></canvas>
          <div class="timer">${icons.clock}<span id="time">00:00.000</span></div>
        </div>
      </div>
      <div class="intro">
        <div class="track-type"><span></span><span id="track-type"></span></div>
        <h1 id="track-name"></h1>
        <div class="race-meta"><span>${icons.flag} ${laps} Runden</span><span>${icons.riders} ${colors.length - 1} Gegner</span></div>
        <div class="race-actions">
          <button class="primary-button" type="button" id="start">${icons.play} Einzelrennen</button>
          <button class="outline-button" type="button" id="lan">${icons.riders} LAN-Multiplayer</button>
        </div>
        <p id="error" role="alert" hidden>Die 3D-Ansicht benötigt WebGL 2. Aktiviere die Hardwarebeschleunigung oder öffne das Spiel in einem anderen Browser.</p>
      </div>
      <div class="speedometer" aria-label="Geschwindigkeit">
        <div class="speed-number"><span id="speed">000</span><small>KM/H</small></div>
        <div class="speed-bars" id="speed-bars" aria-hidden="true">${'<i></i>'.repeat(14)}</div>
      </div>
      <div class="stage-actions">
        <button type="button" id="pause" class="outline-button" aria-label="Rennen pausieren" hidden>${icons.pause}</button>
        <button type="button" id="lan-fullscreen" class="outline-button" aria-label="Vollbild starten" title="Vollbild starten" hidden>${icons.fullscreen}</button>
        <button type="button" id="lan-exit" class="outline-button" aria-label="LAN-Rennen verlassen" title="LAN-Rennen verlassen" hidden>${icons.close}</button>
      </div>
      <div id="countdown" class="countdown" role="status"></div>
      <div id="overlay" class="overlay" hidden>
        <div class="overlay-panel">
          <div id="overlay-label" class="track-type"></div>
          <h2 id="overlay-title"></h2>
          <p id="overlay-detail"></p>
          <button type="button" class="primary-button" id="continue"></button>
          <button type="button" class="plain-button" id="return">Zur Streckenauswahl</button>
        </div>
      </div>
      <div class="touch-controls" role="group" aria-label="Touch-Steuerung">
        <div id="steering-stick" class="steering-stick" role="group" aria-label="Analoger Lenkjoystick für die linke Hand">
          <span class="stick-track" aria-hidden="true"></span>
          <span class="stick-thumb" aria-hidden="true"></span>
        </div>
        <div id="pedals" class="touch-pad" role="group" aria-label="Gas und Bremse für die rechte Hand">
          <button type="button" tabindex="-1" data-key="ArrowDown" aria-label="Bremsen">Bremse</button>
          <button type="button" tabindex="-1" data-key="ArrowUp" aria-label="Gas geben">Gas</button>
        </div>
      </div>
      <div id="rotate-phone" class="overlay rotate-phone" role="status" hidden>
        <div class="overlay-panel">
          <h2>Dreh dein Handy</h2>
          <p>Halte dein Gerät im Querformat, um zu fahren.</p>
          <button class="outline-button" type="button" id="rotate-fullscreen" hidden>Querformat im Vollbild öffnen</button>
        </div>
      </div>
    </section>
    <section class="selection" aria-labelledby="selection-title">
      <h2 id="selection-title">${icons.flag} Strecke wählen</h2>
      <div class="track-grid">
        ${tracks.map((track, i) => `
          <button class="track-card" type="button" data-track="${i}" aria-pressed="${i === 0}">
            <div class="track-thumb"></div>
            <div class="track-card-copy"><span>${track.location}</span><strong>${track.name}</strong><small>${track.subtitle}</small></div>
            <span class="track-radio">${icons.check}</span>
          </button>`).join('')}
      </div>
    </section>
    <footer class="keybar" aria-label="Tastaturbelegung">
      <span><kbd>↑</kbd> Gas</span>
      <span><kbd>↓</kbd> Bremse</span>
      <span><kbd>←</kbd><kbd>→</kbd> Lenken</span>
      <span><kbd>Esc</kbd> Pause</span>
    </footer>
  </main>
  <dialog id="lan-dialog" aria-labelledby="lan-title">
    <div class="lan-nav">
      <button type="button" id="pair-cancel" hidden><span aria-hidden="true">←</span> Zur Lobby</button>
      <button type="button" id="lan-leave">Schließen <span aria-hidden="true">×</span></button>
    </div>
    <div class="lan-dialog-body">
      <p class="pair-step" id="pair-step"></p>
      <div class="dialog-heading"><h2 id="lan-title">LAN-Multiplayer</h2></div>
      <p id="lan-status" role="status"></p>
      <ul id="lan-roster" aria-label="Verbundene Fahrer" hidden></ul>
      ${pairingMarkup}
      <label id="lan-track-label" hidden>Strecke
        <select id="lan-track">${tracks.map((track, i) => `<option value="${i}">${track.name}</option>`).join('')}</select>
      </label>
      <div class="race-actions">
        <button class="primary-button" type="button" id="lan-start" hidden>${icons.play} Rennen starten</button>
      </div>
    </div>
  </dialog>
  <dialog id="controls-dialog" aria-labelledby="controls-title">
    <div class="dialog-heading"><h2 id="controls-title">Steuerung</h2><button class="outline-button" id="close-help" type="button" aria-label="Schließen">${icons.close}</button></div>
    <p class="touch-help">Setze den linken Daumen auf das Lenkfeld. Schiebe ihn vom Aufsetzpunkt aus nach links oder rechts. Kleine Bewegungen lenken leicht ein. Lass los, um die Lenkung zu zentrieren. Halte mit dem rechten Daumen Gas oder Bremse gedrückt. Tippe oben auf die Pausentaste, um das Rennen anzuhalten.</p>
    <dl>
      <div><dt>Gas geben</dt><dd><kbd>↑</kbd></dd></div>
      <div><dt>Bremsen</dt><dd><kbd>↓</kbd></dd></div>
      <div><dt>Lenken</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
      <div><dt>Pause</dt><dd><kbd>Esc</kbd></dd></div>
    </dl>
    <p class="control-tip">Lenke in die Kurve ein und bremse vor engen Kurven.</p>
  </dialog>
`
