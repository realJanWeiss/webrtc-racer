import type { RacePhase } from './game-config'

type RaceSound = {
  phase: RacePhase
  count: string
  lap: number
  finalLap: boolean
  won: boolean
  speedRatio: number
  throttle: boolean
  braking: boolean
  onCurb: boolean
  scraping: boolean
}

type Note = [frequency: number, offset: number, duration: number, volume: number]

const countdownPitches: Record<string, number> = { '3': 523.25, '2': 587.33, '1': 659.25 }
const startCue: Note[] = [[784, 0, 0.12, 0.12], [1046.5, 0.09, 0.27, 0.16]]
const lapCue: Note[] = [[659.25, 0, 0.1, 0.105], [880, 0.075, 0.2, 0.12]]
const finalLapCue: Note[] = [[659.25, 0, 0.09, 0.11], [880, 0.075, 0.09, 0.12], [1174.66, 0.15, 0.23, 0.13]]
const finishCue: Note[] = [[783.99, 0, 0.13, 0.13], [659.25, 0.1, 0.16, 0.12], [523.25, 0.22, 0.32, 0.15]]
const victoryCue: Note[] = [[523.25, 0, 0.12, 0.12], [659.25, 0.09, 0.12, 0.12], [783.99, 0.18, 0.13, 0.13], [1046.5, 0.27, 0.39, 0.16]]

function createAudio() {
  const context = new AudioContext()
  const output = context.createGain()
  output.gain.value = 0
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -12
  compressor.ratio.value = 5
  compressor.attack.value = 0.003
  output.connect(compressor).connect(context.destination)

  const drive = context.createGain()
  drive.gain.value = 0
  drive.connect(output)
  const engine = context.createGain()
  engine.gain.value = 0.12
  const engineFilter = context.createBiquadFilter()
  engineFilter.type = 'lowpass'
  engineFilter.frequency.value = 195
  engineFilter.Q.value = 0.75
  engineFilter.connect(engine).connect(drive)

  const rumble = context.createOscillator()
  rumble.type = 'triangle'
  rumble.frequency.value = 42
  rumble.connect(engineFilter)
  rumble.start()

  const exhaust = context.createOscillator()
  exhaust.type = 'sawtooth'
  exhaust.frequency.value = 84
  const exhaustLevel = context.createGain()
  exhaustLevel.gain.value = 0.38
  exhaust.connect(exhaustLevel).connect(engineFilter)
  exhaust.start()

  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  const roadNoise = context.createBufferSource()
  roadNoise.buffer = noise
  roadNoise.loop = true
  roadNoise.start()

  function noiseLayer(type: BiquadFilterType, frequency: number, resonance: number) {
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = resonance
    const level = context.createGain()
    level.gain.value = 0
    roadNoise.connect(filter).connect(level).connect(drive)
    return { filter, level }
  }

  const wind = noiseLayer('lowpass', 450, 0.65)
  const brake = noiseLayer('bandpass', 1600, 3.2)
  const surface = noiseLayer('bandpass', 400, 0.9)

  return { context, output, drive, engine, engineFilter, rumble, exhaust, noise, wind, brake, surface }
}

export class RaceAudio {
  private audio?: ReturnType<typeof createAudio>
  private phase: RacePhase = 'ready'
  private count = ''
  private lap = 1
  private gear = 0
  private cueGain?: GainNode

  unlock() {
    try {
      const { context } = this.audio ??= createAudio()
      if (context.state !== 'running') void context.resume().catch(() => {})
    } catch {
      // The race can still run in browsers without Web Audio.
    }
  }

  dispose() {
    void this.audio?.context.close().catch(() => {})
    this.audio = undefined
  }

  update({ phase, count, lap, finalLap, won, speedRatio, throttle, braking, onCurb, scraping }: RaceSound) {
    const audio = this.audio
    if (!audio) return

    const now = audio.context.currentTime
    const driving = phase === 'countdown' || phase === 'racing'
    audio.output.gain.setTargetAtTime(driving || phase === 'finished' ? 0.9 : 0, now, 0.012)
    audio.drive.gain.setTargetAtTime(driving ? 1 : 0, now, 0.045)

    // Around each shift point, use a lower threshold to shift back down.
    if (phase === 'ready' || phase === 'countdown') this.gear = 0
    while (this.gear < 3 && speedRatio > (this.gear + 1) * 0.24 + 0.02) this.gear++
    while (this.gear > 0 && speedRatio < this.gear * 0.24 - 0.025) this.gear--
    const revs = 42 + speedRatio * 90 + (speedRatio - this.gear * 0.24) * 120 + (throttle ? 24 : 0)
    audio.engine.gain.setTargetAtTime(0.092 + speedRatio * 0.035 + (throttle ? 0.052 : 0), now, 0.05)
    audio.rumble.frequency.setTargetAtTime(revs, now, 0.055)
    audio.exhaust.frequency.setTargetAtTime(revs * 2, now, 0.055)
    audio.engineFilter.frequency.setTargetAtTime(145 + revs * 2.6 + (throttle ? 145 : 0), now, 0.06)

    audio.wind.level.gain.setTargetAtTime(speedRatio ** 2 * 0.15, now, 0.12)
    audio.wind.filter.frequency.setTargetAtTime(450 + speedRatio * 1250, now, 0.12)
    audio.brake.level.gain.setTargetAtTime(braking ? Math.min(speedRatio * 1.8, 1) * 0.19 : 0, now, 0.035)
    audio.brake.filter.frequency.setTargetAtTime(1550 + speedRatio * 1550, now, 0.05)
    const surfaceLevel = scraping ? 0.2 : onCurb ? 0.11 : 0
    audio.surface.level.gain.setTargetAtTime(surfaceLevel * Math.sqrt(speedRatio), now, 0.04)
    audio.surface.filter.frequency.setTargetAtTime(scraping ? 1650 : 340 + speedRatio * 360, now, 0.04)

    if (phase === 'ready' || phase === 'paused') this.fadeCue()
    if (driving && count && count !== this.count) {
      const pitch = countdownPitches[count]
      if (pitch) this.playCue([[pitch, 0, 0.145, 0.14]])
      if (count === 'LOS!') this.playCue(startCue)
    } else if (phase === 'racing' && lap > this.lap) {
      this.playCue(finalLap ? finalLapCue : lapCue)
    } else if (phase === 'finished' && this.phase !== 'finished') {
      this.playCue(won ? victoryCue : finishCue)
    }
    // A paused countdown keeps its last cue.
    if (phase !== 'paused') this.count = count
    this.phase = phase
    this.lap = lap
  }

  impact(kind: 'barrier' | 'rider', strength: number) {
    const audio = this.audio
    if (!audio || audio.context.state !== 'running') return

    const { context, output, noise } = audio
    const now = context.currentTime
    const barrier = kind === 'barrier'
    const intensity = Math.min(strength, 1)
    const volume = 0.06 + intensity * 0.25
    const duration = (barrier ? 0.15 : 0.09) + intensity * 0.09
    const burst = context.createBufferSource()
    burst.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = barrier ? 'bandpass' : 'lowpass'
    filter.frequency.setValueAtTime((barrier ? 2100 : 1000) + intensity * 1200, now)
    filter.frequency.exponentialRampToValueAtTime(barrier ? 360 : 180, now + duration)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, now)
    envelope.gain.linearRampToValueAtTime(volume, now + 0.004)
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration)
    burst.connect(filter).connect(envelope).connect(output)
    burst.start(now, Math.random() * 0.7, duration)
    this.tone(output, 'sine', (barrier ? 142 : 106) + intensity * 32, barrier ? 43 : 58, now, duration, volume * 0.65)
  }

  private fadeCue() {
    if (!this.cueGain) return
    this.cueGain.gain.setTargetAtTime(0, this.cueGain.context.currentTime, 0.008)
    this.cueGain = undefined
  }

  private playCue(notes: Note[]) {
    const { context, output } = this.audio!
    this.fadeCue()
    const cue = context.createGain()
    cue.connect(output)
    this.cueGain = cue
    const now = context.currentTime
    const tones = notes.map(([pitch, offset, duration, volume]) =>
      this.tone(cue, 'triangle', pitch, pitch, now + offset, duration, volume),
    )
    tones.at(-1)!.onended = () => {
      cue.disconnect()
      if (this.cueGain === cue) this.cueGain = undefined
    }
  }

  private tone(destination: GainNode, type: OscillatorType, from: number, to: number, start: number, duration: number, volume: number) {
    const { context } = this.audio!
    const oscillator = context.createOscillator()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, start)
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration * 0.6)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(volume, start + 0.006)
    envelope.gain.exponentialRampToValueAtTime(0.001, start + duration)
    oscillator.connect(envelope).connect(destination)
    oscillator.start(start)
    oscillator.stop(start + duration)
    return oscillator
  }
}
