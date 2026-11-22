function createAudio() {
  const context = new AudioContext()
  const output = context.createGain()
  output.gain.value = 0
  output.connect(context.destination)

  const engine = context.createGain()
  engine.gain.value = 0
  const engineFilter = context.createBiquadFilter()
  engineFilter.type = 'lowpass'
  engineFilter.frequency.value = 180
  engineFilter.connect(engine).connect(output)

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

  const tire = context.createBufferSource()
  tire.buffer = noise
  tire.loop = true
  const tireFilter = context.createBiquadFilter()
  tireFilter.type = 'bandpass'
  tireFilter.frequency.value = 1250
  tireFilter.Q.value = 2.4
  const brake = context.createGain()
  brake.gain.value = 0
  tire.connect(tireFilter).connect(brake).connect(output)
  tire.start()

  return { context, output, engine, engineFilter, rumble, exhaust, noise, tireFilter, brake }
}

export class RaceAudio {
  private audio?: ReturnType<typeof createAudio>
  private count = ''

  unlock() {
    try {
      const { context } = this.audio ??= createAudio()
      if (context.state !== 'running') void context.resume().catch(() => {})
    } catch {
      // The race can still run in browsers without Web Audio.
    }
  }

  update(active: boolean, count: string | undefined, speedRatio: number, accelerating: boolean, braking: boolean) {
    const audio = this.audio
    if (!audio) return

    const now = audio.context.currentTime
    const revs = 42 + speedRatio * 102 + (accelerating ? 27 : 0)
    audio.output.gain.setTargetAtTime(active ? 1 : 0, now, 0.012)
    audio.engine.gain.setTargetAtTime(active ? 0.11 + speedRatio * 0.04 + (accelerating ? 0.045 : 0) : 0, now, 0.04)
    audio.rumble.frequency.setTargetAtTime(revs, now, 0.07)
    audio.exhaust.frequency.setTargetAtTime(revs * 2, now, 0.07)
    audio.engineFilter.frequency.setTargetAtTime(180 + speedRatio * 530 + (accelerating ? 160 : 0), now, 0.07)
    audio.brake.gain.setTargetAtTime(braking ? Math.min(speedRatio * 3, 1) * 0.22 : 0, now, 0.035)
    audio.tireFilter.frequency.setTargetAtTime(1250 + speedRatio * 1250, now, 0.05)

    // Keep the last cue while paused so resuming does not repeat it.
    if (active && count !== this.count && count) {
      const go = count === 'LOS!'
      this.tone('triangle', go ? 1046 : 660, go ? 1568 : 660, go ? 0.31 : 0.16, go ? 0.24 : 0.18)
    }
    if (count !== undefined) this.count = count
  }

  impact(strength: number) {
    const audio = this.audio
    if (!audio || audio.context.state !== 'running') return

    const { context, output, noise } = audio
    const now = context.currentTime
    const volume = 0.07 + Math.min(strength, 1) * 0.29
    const burst = context.createBufferSource()
    burst.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(2200, now)
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.21)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, now)
    envelope.gain.linearRampToValueAtTime(volume, now + 0.004)
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.23)
    burst.connect(filter).connect(envelope).connect(output)
    burst.start(now, Math.random() * 0.7, 0.24)
    this.tone('sine', 124, 40, 0.19, volume * 0.65)
  }

  private tone(type: OscillatorType, from: number, to: number, duration: number, volume: number) {
    const { context, output } = this.audio!
    const now = context.currentTime
    const tone = context.createOscillator()
    tone.type = type
    tone.frequency.setValueAtTime(from, now)
    tone.frequency.exponentialRampToValueAtTime(to, now + duration * 0.55)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, now)
    envelope.gain.linearRampToValueAtTime(volume, now + 0.008)
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration)
    tone.connect(envelope).connect(output)
    tone.start(now)
    tone.stop(now + duration)
  }
}
