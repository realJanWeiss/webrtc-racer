import type { Controls } from './physics'

const stickTravel = 28
const releaseEvents = ['pointerup', 'pointercancel', 'lostpointercapture'] as const

export function bindTouchControls(
  stick: HTMLElement,
  pedals: HTMLElement,
  canDrive: () => boolean,
  onChange: (controls: Controls) => void,
  signal: AbortSignal,
) {
  const listenerOptions = { signal }
  const pedalButtons = [...pedals.querySelectorAll<HTMLButtonElement>('button[data-key]')]
  const pedalPointers = new Map<number, string | undefined>()
  let steeringPointer: number | undefined
  let steeringOrigin = 0
  let steering = 0

  function publish() {
    const pressed = new Set(pedalPointers.values())
    for (const button of pedalButtons) {
      button.toggleAttribute('data-held', pressed.has(button.dataset.key))
    }
    onChange({ steering, gas: pressed.has('ArrowUp'), brake: pressed.has('ArrowDown') })
  }

  function moveSteering(clientX: number) {
    // Keep full lock at the thumb when it slides past the virtual stick's stop.
    const offset = Math.max(-stickTravel, Math.min(stickTravel, clientX - steeringOrigin))
    steeringOrigin = clientX - offset
    const strength = Math.max(0, (Math.abs(offset) - 2) / (stickTravel - 2))
    steering = Math.sign(offset) * strength * (0.65 + 0.35 * strength)
    stick.style.setProperty('--stick-offset', `${offset}px`)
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

  pedals.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !canDrive()) return
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-key]')
    if (!button) return
    event.preventDefault()
    pedals.setPointerCapture(event.pointerId)
    pedalPointers.set(event.pointerId, button.dataset.key)
    publish()
  }, listenerOptions)
  pedals.addEventListener('pointermove', event => {
    if (!pedalPointers.has(event.pointerId)) return
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('[data-key]')
    const key = button && pedals.contains(button) ? button.dataset.key : undefined
    if (key === pedalPointers.get(event.pointerId)) return
    pedalPointers.set(event.pointerId, key)
    publish()
  }, listenerOptions)
  for (const type of releaseEvents) {
    pedals.addEventListener(type, event => {
      if (pedalPointers.delete(event.pointerId)) publish()
    }, listenerOptions)
  }
  stick.addEventListener('contextmenu', event => event.preventDefault(), listenerOptions)
  pedals.addEventListener('contextmenu', event => event.preventDefault(), listenerOptions)

  return function reset() {
    resetSteering()
    pedalPointers.clear()
    publish()
  }
}
