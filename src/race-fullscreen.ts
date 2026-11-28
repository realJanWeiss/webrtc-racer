type LockableOrientation = ScreenOrientation & {
  lock?: (mode: 'landscape') => Promise<void>
}

export function createRaceFullscreen(stage: HTMLElement, touch: boolean) {
  const orientation = screen.orientation as LockableOrientation | undefined
  const canLockLandscape = touch && typeof orientation?.lock === 'function'
  let currentEntry: { target: HTMLElement } | undefined
  let landscapeRequested = false

  return {
    get canRotate() {
      return !document.fullscreenElement && canLockLandscape && document.fullscreenEnabled
    },

    async enter(target = stage, onEnter?: () => void) {
      if (document.fullscreenEnabled && !document.fullscreenElement) {
        const entry = { target }
        currentEntry = entry
        try {
          await target.requestFullscreen()
          if (currentEntry !== entry) {
            // A newer entry for the same target owns its fullscreen state.
            if (document.fullscreenElement === target && currentEntry?.target !== target) {
              await document.exitFullscreen().catch(() => {})
            }
            return
          }
          onEnter?.()
        } catch {
          // Orientation locking can also work in an installed app without fullscreen.
        }
        if (currentEntry !== entry) return
      }
      if (canLockLandscape) {
        landscapeRequested = true
        void orientation?.lock?.('landscape').catch(() => {})
      }
    },

    exit() {
      const entry = currentEntry
      currentEntry = undefined
      if (landscapeRequested) {
        try {
          orientation?.unlock()
        } catch {
          // Some browsers expose the API but reject orientation changes.
        }
        landscapeRequested = false
      }
      const fullscreen = document.fullscreenElement
      if (fullscreen === entry?.target || fullscreen === stage || fullscreen === document.documentElement) {
        return document.exitFullscreen().catch(() => {})
      }
    },
  }
}
