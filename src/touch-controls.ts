import type { Controls } from './physics'

const fullSteeringTravel = 56
const thumbTravel = 28
const deadZone = 4
const releaseEvents = ['pointerup', 'pointercancel', 'lostpointercapture'] as const

export function bindTouchControls(
  stick: HTMLElement,
  pedals: HTMLElement,
  canDrive: () => boolean,
  onChange: (controls: Controls) => void,
  signal: AbortSignal,
) {
  const listenerOptions = { signal }
  let pedalState = { gas: false, brake: false }
  let steeringPointer: number | undefined
  let steeringOrigin = 0
  let steering = 0

  function publish() {
    onChange({ steering, ...pedalState })
  }

  function moveSteering(clientX: number) {
    // Keep neutral at the initial touch point even when a drag goes past full lock.
    const offset = Math.max(-fullSteeringTravel, Math.min(fullSteeringTravel, clientX - steeringOrigin))
    const strength = Math.max(0, (Math.abs(offset) - deadZone) / (fullSteeringTravel - deadZone))
    steering = strength === 0 ? 0 : Math.sign(offset) * strength * (0.45 + 0.55 * strength)
    stick.style.setProperty('--stick-offset', `${offset * (thumbTravel / fullSteeringTravel)}px`)
    publish()
  }

  function resetSteering() {
    steeringPointer = undefined
    steering = 0
    stick.removeAttribute('data-held')
    stick.style.removeProperty('--stick-offset')
  }

  stick.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !canDrive() || steeringPointer !== undefined) return
    event.preventDefault()
    stick.setPointerCapture(event.pointerId)
    steeringOrigin = event.clientX
    steeringPointer = event.pointerId
    stick.setAttribute('data-held', '')
    moveSteering(event.clientX)
  }, listenerOptions)
  stick.addEventListener('pointermove', event => {
    if (event.pointerId === steeringPointer) moveSteering(event.clientX)
  }, listenerOptions)
  for (const type of releaseEvents) {
    stick.addEventListener(type, event => {
      if (event.pointerId !== steeringPointer) return
      resetSteering()
      publish()
    }, listenerOptions)
  }

  stick.addEventListener('contextmenu', event => event.preventDefault(), listenerOptions)
  const resetPedals = bindPedals(pedals, canDrive, state => {
    pedalState = state
    publish()
  }, signal)

  return function reset() {
    resetSteering()
    resetPedals()
  }
}

export function bindPedals(
  pedals: HTMLElement,
  canDrive: () => boolean,
  onChange: (controls: Pick<Controls, 'gas' | 'brake'>) => void,
  signal: AbortSignal,
) {
  const listenerOptions = { signal }
  const buttons = [...pedals.querySelectorAll<HTMLButtonElement>('button[data-key]')]
  const pointers = new Map<number, string | undefined>()

  function publish() {
    const pressed = new Set(pointers.values())
    for (const button of buttons) button.toggleAttribute('data-held', pressed.has(button.dataset.key))
    onChange({ gas: pressed.has('ArrowUp'), brake: pressed.has('ArrowDown') })
  }

  pedals.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !canDrive()) return
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-key]')
    if (!button) return
    event.preventDefault()
    pedals.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, button.dataset.key)
    publish()
  }, listenerOptions)
  pedals.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('[data-key]')
    const key = button && pedals.contains(button) ? button.dataset.key : undefined
    if (key === pointers.get(event.pointerId)) return
    pointers.set(event.pointerId, key)
    publish()
  }, listenerOptions)
  for (const type of releaseEvents) {
    pedals.addEventListener(type, event => {
      if (pointers.delete(event.pointerId)) publish()
    }, listenerOptions)
  }
  pedals.addEventListener('contextmenu', event => event.preventDefault(), listenerOptions)

  return function reset() {
    pointers.clear()
    publish()
  }
}
