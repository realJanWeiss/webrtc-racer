const radians = Math.PI / 180
const deadZone = 3 * radians
const fullLock = 35 * radians

export function wheelRoll(beta: number | null, gamma: number | null) {
  if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return

  // Project gravity onto the screen plane using the Device Orientation rotation order.
  const horizontal = Math.cos(beta * radians) * Math.sin(gamma * radians)
  const vertical = -Math.sin(beta * radians)
  if (Math.hypot(horizontal, vertical) < 0.25) return
  return Math.atan2(horizontal, -vertical)
}

export function wheelSteering(roll: number, center: number) {
  // Work in device coordinates so rotating the browser viewport cannot change the center.
  const delta = Math.atan2(Math.sin(roll - center), Math.cos(roll - center))
  const strength = Math.min(1, Math.max(0, (Math.abs(delta) - deadZone) / (fullLock - deadZone)))
  return strength === 0 ? 0 : Math.sign(delta) * strength
}
