type LockableOrientation = ScreenOrientation & {
  lock?: (mode: 'landscape') => Promise<void>
}

export class RaceDisplay {
  readonly touch = matchMedia('(any-pointer: coarse)')
  readonly portrait = matchMedia('(any-pointer: coarse) and (orientation: portrait)')

  private readonly stage: HTMLElement
  private readonly orientation = screen.orientation as LockableOrientation | undefined
  private readonly canLockLandscape = this.touch.matches && typeof this.orientation?.lock === 'function'
  private landscapeRequested = false

  constructor(stage: HTMLElement, rotateFullscreen: HTMLButtonElement, onExitFullscreen: () => void) {
    this.stage = stage
    rotateFullscreen.hidden = !this.canLockLandscape || !document.fullscreenEnabled
    rotateFullscreen.addEventListener('click', () => void this.enter())
    document.addEventListener('fullscreenchange', () => {
      const fullscreen = document.fullscreenElement
      rotateFullscreen.hidden = !!fullscreen || !this.canLockLandscape || !document.fullscreenEnabled
      if (!fullscreen) onExitFullscreen()
    })
  }

  async enter(target = this.stage, onEnter?: () => void) {
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      try {
        await target.requestFullscreen()
        onEnter?.()
      } catch {
        // Orientation locking can also work in an installed app without fullscreen.
      }
    }
    if (this.canLockLandscape) {
      this.landscapeRequested = true
      void this.orientation?.lock?.('landscape').catch(() => {})
    }
  }

  exit() {
    if (this.landscapeRequested) {
      try {
        this.orientation?.unlock()
      } catch {
        // Some browsers expose the API but reject orientation changes.
      }
      this.landscapeRequested = false
    }
    if (document.fullscreenElement === this.stage || document.fullscreenElement === document.documentElement) {
      return document.exitFullscreen().catch(() => {})
    }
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
