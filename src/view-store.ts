export type ViewStore<T extends object> = {
  getSnapshot: () => T
  subscribe: (listener: () => void) => () => void
  publish: (value: T) => void
  patch: (changes: Partial<T>) => void
}

export function createViewStore<T extends object>(initial: T): ViewStore<T> {
  let snapshot = initial
  const listeners = new Set<() => void>()

  function publish(value: T) {
    if (Object.is(value, snapshot)) return
    snapshot = value
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    publish,
    patch(changes) {
      const keys = Object.keys(changes) as (keyof T)[]
      if (keys.some(key => !Object.is(snapshot[key], changes[key]))) {
        publish({ ...snapshot, ...changes })
      }
    },
  }
}
