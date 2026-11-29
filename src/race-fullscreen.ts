type LockableOrientation = ScreenOrientation & {
  lock?: (mode: 'landscape') => Promise<void>
}

export function createRaceFullscreen(stage: HTMLElement, touch: boolean) {
  const orientation = screen.orientation as LockableOrientation | undefined
  const canLockLandscape = touch && typeof orientation?.lock === 'function'
  let currentEntry: symbol | undefined
  let landscapeRequested = false

  return {
    get canRotate() {
      return !document.fullscreenElement && canLockLandscape && document.fullscreenEnabled
    },

    async enter(onLandscapeResult?: (locked: boolean) => void) {
      if (document.fullscreenEnabled && !document.fullscreenElement) {
        const entry = currentEntry = Symbol()
        try {
          await stage.requestFullscreen()
        } catch {
          // Orientation locking can also work in an installed app without fullscreen.
        }
        if (currentEntry !== entry) {
          // A newer request owns the stage. Only undo a late entry after exit.
          if (currentEntry === undefined && document.fullscreenElement === stage) {
            await document.exitFullscreen().catch(() => {})
          }
          return
        }
      }
      if (canLockLandscape) {
        landscapeRequested = true
        void orientation?.lock?.('landscape').then(() => onLandscapeResult?.(true), () => onLandscapeResult?.(false))
      } else {
        onLandscapeResult?.(false)
      }
    },

    exit() {
      currentEntry = undefined
      if (landscapeRequested) {
        try {
          orientation?.unlock()
        } catch {
          // Some browsers expose the API but reject orientation changes.
        }
        landscapeRequested = false
      }
      if (document.fullscreenElement === stage) {
        return document.exitFullscreen().catch(() => {})
      }
    },
  }
}
