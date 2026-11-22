import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import { minimumPlayers, snapshotInterval } from '../src/lan-protocol.ts'
import type { Lobby, ServerMessage, Snapshot } from '../src/lan-protocol.ts'
import { physicsStep } from '../src/physics.ts'
import type { Controls } from '../src/physics.ts'
import { createRoute, tracks } from '../src/route.ts'
import { colors, Simulation } from '../src/simulation.ts'
import type { Impact } from '../src/simulation.ts'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT ?? 3000)
const host = dev ? '127.0.0.1' : '0.0.0.0'
const dist = fileURLToPath(new URL('../dist', import.meta.url))
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

const http = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  if (dev) {
    response.writeHead(404).end()
    return
  }
  try {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const path = resolve(dist, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname))
    if (!path.startsWith(dist + sep)) {
      response.writeHead(404).end()
      return
    }
    const content = await readFile(path)
    response.writeHead(200, {
      'Content-Type': mime[extname(path)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    }).end(request.method === 'HEAD' ? undefined : content)
  } catch {
    response.writeHead(404).end()
  }
})

const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 })
http.on('upgrade', (request, socket, head) => {
  const origin = request.headers.origin
  if (request.url !== '/ws' || (origin && origin !== `http://${request.headers.host}` && origin !== `https://${request.headers.host}`)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  sockets.handleUpgrade(request, socket, head, client => sockets.emit('connection', client))
})

type Player = { slot: number; alive: boolean; inputAt: number }
const players = new Map<WebSocket, Player>()
const inputs = new Map<number, Controls>()
let phase: Lobby['phase'] = 'ready'
let simulation: Simulation | undefined
let countdown = 0
let track = 0
let race = 0
let impacts: Impact[] = []

function send(socket: WebSocket, message: ServerMessage) {
  if (socket.readyState !== WebSocket.OPEN) return
  // A stalled client must not accumulate an unbounded queue of obsolete states.
  if (socket.bufferedAmount > 64 * 1024) {
    socket.terminate()
    return
  }
  socket.send(JSON.stringify(message))
}

function sendLobby() {
  const slots = [...players.values()].map(player => player.slot)
  for (const [socket, player] of players) {
    send(socket, { type: 'lobby', slot: player.slot, host: slots[0], players: slots, phase })
  }
}

function sendSnapshot() {
  if (!simulation || phase === 'ready') return
  const message: Snapshot = {
    type: 'snapshot', phase, track, race, time: simulation.time, countdown, riders: simulation.riders, impacts,
  }
  impacts = []
  for (const socket of players.keys()) send(socket, message)
}

function finishIfDone() {
  const current = simulation
  if (phase !== 'racing' || !current) return
  if ([...players.values()].every(({ slot }) => current.riders[slot].finish !== null)) {
    phase = 'finished'
    sendSnapshot()
    sendLobby()
  }
}

sockets.on('connection', socket => {
  socket.on('error', () => socket.terminate())
  if (phase === 'countdown' || phase === 'racing' || players.size >= colors.length) {
    send(socket, { type: 'error', message: 'Das Rennen läuft bereits oder alle Fahrerplätze sind belegt.' })
    socket.close(1008)
    return
  }

  const taken = [...players.values()].map(player => player.slot)
  const slot = colors.findIndex((_, index) => !taken.includes(index))
  const player: Player = { slot, alive: true, inputAt: 0 }
  players.set(socket, player)
  sendLobby()

  socket.on('pong', () => { player.alive = true })
  socket.on('message', (raw, binary) => {
    if (binary) return
    let message
    try {
      message = JSON.parse(raw.toString())
    } catch {
      return
    }
    if (message?.type === 'start') {
      if (players.keys().next().value !== socket || players.size < minimumPlayers || (phase !== 'ready' && phase !== 'finished')) return
      if (!Number.isInteger(message.track) || !tracks[message.track]) return
      track = message.track
      race++
      simulation = new Simulation(createRoute(tracks[track]), [...players.values()].map(({ slot }) => slot))
      inputs.clear()
      impacts = []
      countdown = 3
      phase = 'countdown'
      accumulator = 0
      previous = performance.now()
      snapshotAt = previous
      sendLobby()
      sendSnapshot()
    } else if (message?.type === 'input' && (phase === 'countdown' || phase === 'racing')) {
      const { steering, gas, brake } = message.controls ?? {}
      if (!Number.isFinite(steering) || typeof gas !== 'boolean' || typeof brake !== 'boolean') return
      inputs.set(slot, { steering: Math.max(-1, Math.min(1, steering)), gas, brake })
      player.inputAt = performance.now()
    }
  })
  socket.on('close', () => {
    players.delete(socket)
    inputs.delete(slot)
    if (players.size === 0) {
      phase = 'ready'
      simulation = undefined
      return
    }
    if (phase === 'countdown' || phase === 'racing') simulation?.abandon(slot)
    finishIfDone()
    sendLobby()
  })
})

let previous = performance.now()
let snapshotAt = previous
let accumulator = 0
setInterval(() => {
  const now = performance.now()
  accumulator += Math.min((now - previous) / 1000, 0.1)
  previous = now
  if (!simulation || (phase !== 'countdown' && phase !== 'racing')) {
    accumulator = 0
    return
  }
  for (const { slot, inputAt } of players.values()) {
    if (now - inputAt > 500) inputs.delete(slot)
  }
  while (accumulator >= physicsStep) {
    accumulator -= physicsStep
    if (phase === 'countdown') {
      countdown = Math.max(0, countdown - physicsStep)
      if (countdown <= 1e-9) {
        phase = 'racing'
        sendLobby()
      }
    } else {
      simulation.step(physicsStep, inputs, event => impacts.push(event))
    }
  }
  finishIfDone()
  if (now - snapshotAt >= snapshotInterval && (phase === 'countdown' || phase === 'racing')) {
    snapshotAt = now - (now - snapshotAt) % snapshotInterval
    sendSnapshot()
  }
}, 1000 / 120)

setInterval(() => {
  for (const [socket, player] of players) {
    if (!player.alive) socket.terminate()
    else {
      player.alive = false
      socket.ping()
    }
  }
}, 5000)

http.listen(port, host, () => {
  console.log(dev ? `LAN-WebSocket auf ws://${host}:${port}/ws` : `LAN-Spiel auf Port ${port}. Im Browser die LAN-IP dieses Rechners verwenden.`)
})
