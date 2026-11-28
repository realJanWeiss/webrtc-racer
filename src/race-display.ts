import { createRaceFullscreen } from './race-fullscreen.ts'

export class RaceDisplay {
  readonly touch = matchMedia('(any-pointer: coarse)')
  readonly portrait = matchMedia('(any-pointer: coarse) and (orientation: portrait)')
  readonly fullscreen: ReturnType<typeof createRaceFullscreen>

  private readonly stage: HTMLElement

  constructor(stage: HTMLElement) {
    this.stage = stage
    this.fullscreen = createRaceFullscreen(stage, this.touch.matches)
  }

  focus() {
    const { stage } = this
    stage.focus({ preventScroll: true })
    if (!this.touch.matches || document.fullscreenElement === stage) return

    const { top, bottom } = stage.getBoundingClientRect()
    const viewport = window.visualViewport
    const visibleTop = viewport?.offsetTop ?? 0
    const visibleBottom = visibleTop + (viewport?.height ?? window.innerHeight)
    if (top < visibleTop || bottom > visibleBottom) stage.scrollIntoView({ block: 'nearest' })
  }
}
