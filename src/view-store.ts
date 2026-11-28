export type ViewStore<T> = {
  getSnapshot: () => T
  subscribe: (listener: () => void) => () => void
  publish: (value: T) => void
}

export function createViewStore<T>(initial: T): ViewStore<T> {
  let snapshot = initial
  const listeners = new Set<() => void>()

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    publish(value) {
      if (Object.is(value, snapshot)) return
      snapshot = value
      for (const listener of listeners) listener()
    },
  }
}
