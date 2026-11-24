import * as T from 'three'

export const kaijuPatrol = { x: 74, z: -219, width: 65, depth: 16 }

export function createCityKaiju(scene: T.Scene) {
  const hide = new T.MeshStandardMaterial({ color: 0x273449, roughness: 0.8, flatShading: true })
  const armor = new T.MeshStandardMaterial({ color: 0x3b425d, roughness: 0.72, flatShading: true })
  const underside = new T.MeshStandardMaterial({ color: 0x59506b, roughness: 0.87, flatShading: true })
  const crystal = new T.MeshStandardMaterial({
    color: 0x522559, emissive: 0xe851ad, emissiveIntensity: 0.52, roughness: 0.48, flatShading: true,
  })
  const eye = new T.MeshBasicMaterial({ color: 0x99f8ff })
  const teeth = new T.MeshStandardMaterial({ color: 0xaaa1a5, roughness: 0.88 })
  const mouth = new T.MeshBasicMaterial({ color: 0x211427 })
  const scaleGeometry = new T.IcosahedronGeometry(1, 1)
  const talonGeometry = new T.ConeGeometry(1, 2, 5)
  const finShape = new T.Shape()
  finShape.moveTo(-1, 0)
  finShape.lineTo(-1.14, 0.61)
  finShape.lineTo(-1.78, 1.6)
  finShape.lineTo(-0.51, 1.27)
  finShape.lineTo(0.55, 0.73)
  finShape.lineTo(0.74, 0)
  finShape.closePath()
  const finGeometry = new T.ExtrudeGeometry(finShape, {
    depth: 0.24, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.09, bevelThickness: 0.13,
  })
  finGeometry.translate(0, 0, -0.12)
  finGeometry.rotateY(-Math.PI / 2)

  function part(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material,
    x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    parent.add(mesh)
    return mesh
  }

  const node = new T.Group()
  node.name = 'Night Shift Kaiju'
  scene.add(node)
  const body = new T.Group()
  node.add(body)
  part(body, scaleGeometry, hide, 0, 0, -1, 12.4, 11, 13)
  part(body, scaleGeometry, hide, 0, 13, 1, 15.2, 20, 12.8).rotation.x = 0.15
  part(body, scaleGeometry, armor, 0, 23, 0, 17, 12, 11.6)
  part(body, scaleGeometry, underside, 0, 13, 8, 11.8, 16, 6.1).rotation.x = 0.13
  part(body, scaleGeometry, hide, 0, 29, 6, 10.4, 11.5, 9.6)

  for (const [y, z, size, pitch] of [[5, -11.4, 8, 1.34], [15, -11.5, 9.3, 1.22], [26, -9.2, 10.3, 0.94], [33, -4, 7, 0.62]]) {
    part(body, finGeometry, crystal, 0, y, z, size, size, size * 0.75).rotation.x = -pitch
    for (const side of [-1, 1]) {
      part(body, finGeometry, armor, side * 6.4, y - 0.9, z + 1.7, size * 0.84, size * 0.57, size * 0.64)
        .rotation.set(-pitch, 0, side * -0.43)
    }
  }

  const head = new T.Group()
  head.position.set(0, 34, 8)
  body.add(head)
  part(head, scaleGeometry, armor, 0, 3.2, 3.3, 8, 7.2, 9.5)
  part(head, scaleGeometry, hide, 0, 0.85, 10, 6.9, 3.7, 8.8)
  part(head, scaleGeometry, mouth, 0, -1.9, 10, 6.3, 1.4, 7.5)
  const jaw = new T.Group()
  jaw.position.set(0, -1.5, 1.8)
  head.add(jaw)
  part(jaw, scaleGeometry, underside, 0, -1.25, 7.3, 6.25, 2, 8.5)
  for (const side of [-1, 1]) {
    part(head, scaleGeometry, eye, side * 6.57, 3.4, 7.6, 1.02, 0.87, 1.8)
    part(head, scaleGeometry, hide, side * 6.5, 4.85, 6.8, 1.95, 1.32, 3.45)
      .rotation.x = 0.2
    part(head, finGeometry, armor, side * 5.3, 5, -0.6, 6.2, 5.2, 6.6)
      .rotation.set(-0.28, 0, side * -0.39)
    for (let i = 0; i < 3; i++) {
      part(head, talonGeometry, teeth, side * (5.55 - i * 0.49), -2.15, 9.8 + i * 2.1, 0.59, 1.12 - i * 0.15, 0.63)
        .rotation.z = Math.PI
    }
  }

  const arms = [-1, 1].map(side => {
    const shoulder = new T.Group()
    shoulder.position.set(side * 13, 22.6, 4.4)
    shoulder.rotation.z = side * 0.25
    body.add(shoulder)
    part(shoulder, scaleGeometry, hide, side * 1.05, -5.1, 0, 5, 8, 5)
    part(shoulder, scaleGeometry, armor, side * 1.6, -11.2, 3.55, 3.7, 4.4, 6).rotation.x = -0.52
    for (const offset of [-1.5, 0, 1.5]) {
      part(shoulder, talonGeometry, teeth, side * 1.6 + offset, -13.2, 7.9, 0.66, 1.83, 0.72)
        .rotation.x = 2.2
    }
    return shoulder
  })

  const legs = [-1, 1].map(side => {
    const thigh = new T.Mesh(scaleGeometry, hide)
    const shin = new T.Mesh(scaleGeometry, armor)
    const foot = new T.Group()
    node.add(thigh, shin, foot)
    part(foot, scaleGeometry, hide, 0, 1.85, 2.7, 6.7, 2.9, 8.3)
    for (const offset of [-3, 0, 3]) {
      part(foot, talonGeometry, teeth, offset, 1.03, 8.85 - Math.abs(offset) * 0.4, 1.17, 2.1, 1.06)
        .rotation.x = Math.PI / 2
    }
    return { side, thigh, shin, foot }
  })

  const tail = Array.from({ length: 7 }, (_, i) => {
    const joint = new T.Group()
    node.add(joint)
    const width = 8.8 - i * 1.18
    const segment = part(joint, scaleGeometry, i % 2 === 0 ? hide : armor, 0, 0, 0, width, 1, width * 0.87)
    part(joint, finGeometry, crystal, 0, 0, -width * 0.78, width * 0.6, width * 0.66, width * 0.63)
      .rotation.x = -Math.PI / 2
    return { joint, segment }
  })

  const up = new T.Vector3(0, 1, 0)
  const axis = new T.Vector3()
  function orient(segment: T.Object3D, start: T.Vector3, end: T.Vector3) {
    axis.subVectors(start, end)
    const length = axis.length()
    segment.position.copy(start).lerp(end, 0.5)
    segment.quaternion.setFromUnitVectors(up, axis.divideScalar(length))
    return length
  }

  const aimSearchlights = createSearchlights(scene)
  const hip = new T.Vector3()
  const knee = new T.Vector3()
  const ankle = new T.Vector3()
  const tailStart = new T.Vector3()
  const tailEnd = new T.Vector3()

  function setTime(time: number) {
    const pace = 0.12
    const path = -2.82 + time * pace
    node.position.set(kaijuPatrol.x + Math.cos(path) * kaijuPatrol.width, 0,
      kaijuPatrol.z + Math.sin(path) * kaijuPatrol.depth)
    const dx = -Math.sin(path) * kaijuPatrol.width
    const dz = Math.cos(path) * kaijuPatrol.depth
    node.rotation.y = Math.atan2(dx, dz)
    const strideDuration = 4.2
    const stanceFraction = 0.59
    const stride = time / strideDuration + 0.18
    const stepLength = Math.hypot(dx, dz) * pace * strideDuration * stanceFraction
    const halfStep = stepLength / 2
    const cycle = stride * Math.PI * 2
    const call = Math.pow(Math.max(0, Math.sin(time * 0.5 - 0.25)), 5)
    body.position.y = 37 + Math.cos(cycle * 2) * 1.05 + call * 1.2
    body.rotation.z = Math.sin(cycle) * 0.034
    head.rotation.x = -0.25 * call + Math.cos(cycle * 2) * 0.045
    head.rotation.y = 0.31 + Math.sin(cycle * 0.65) * 0.17
    jaw.rotation.x = 0.58 * call
    crystal.emissiveIntensity = 0.38 + 0.9 * call
    for (const [i, arm] of arms.entries()) arm.rotation.x = Math.cos(cycle + i * Math.PI) * 0.21 - call * 0.21

    for (const { side, thigh, shin, foot } of legs) {
      const phase = (stride + (side > 0 ? 0.5 : 0)) % 1
      const swing = T.MathUtils.smoothstep(phase, stanceFraction, 1)
      const step = phase < stanceFraction
        ? T.MathUtils.lerp(halfStep, -halfStep, phase / stanceFraction)
        : T.MathUtils.lerp(-halfStep, halfStep, swing)
      const lift = Math.sin(Math.PI * swing) * 5.2
      foot.position.set(side * 9.3, lift, step)
      hip.set(side * 7.9, body.position.y + 0.2, 0)
      knee.set(side * 10.6, 20 + lift * 0.42, 6.6 + step * 0.46)
      ankle.set(foot.position.x, lift + 3, step + 0.6)
      thigh.scale.set(7.8, orient(thigh, hip, knee) * 0.7, 8.2)
      shin.scale.set(4.95, orient(shin, knee, ankle) * 0.68, 5.3)
    }

    tailStart.set(0, body.position.y - 2, -7.5)
    for (const [i, { joint, segment }] of tail.entries()) {
      const reach = (i + 1) / tail.length
      tailEnd.set(Math.sin(cycle * 0.72 - reach * 2.2) * reach * 11 + reach * reach * 12,
        T.MathUtils.lerp(body.position.y - 2, 7.3, Math.sin(reach * 1.74)), -8 - reach * 55)
      segment.scale.y = orient(joint, tailStart, tailEnd) * 0.79
      tailStart.copy(tailEnd)
    }
    aimSearchlights(time)
  }

  setTime(0)
  return setTime
}

function createSearchlights(scene: T.Scene) {
  const geometry = new T.ConeGeometry(1, 1, 32, 1, true)
    .rotateX(Math.PI).translate(0, 0.5, 0)
  const lights = [[-21, -207, 0xa183ff], [92, -196, 0x66ceff]].map(([x, z, color]) => {
    const material = new T.ShaderMaterial({
      uniforms: { tint: { value: new T.Color(color) } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        varying float height;
        varying vec3 viewNormal, viewPosition;
        void main() {
          height = position.y;
          vec4 view = modelViewMatrix * vec4(position, 1.);
          viewPosition = -view.xyz;
          viewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: `
        uniform vec3 tint;
        varying float height;
        varying vec3 viewNormal, viewPosition;
        void main() {
          float facing = max(0., dot(normalize(viewNormal), normalize(viewPosition)));
          float falloff = smoothstep(0., .07, height) * (1. - smoothstep(.18, .95, height));
          gl_FragColor = vec4(tint, facing * facing * falloff * .26);
          #include <colorspace_fragment>
        }
      `,
    })
    const beam = new T.Mesh(geometry, material)
    beam.position.set(x, 23, z)
    beam.scale.set(13, 168, 13)
    scene.add(beam)
    return beam
  })

  return (time: number) => {
    lights[0].rotation.set(0.08, 0, 0.46 + Math.sin(time * 0.27) * 0.3)
    lights[1].rotation.set(-0.37, 0, -0.42 + Math.sin(time * 0.23 + 0.8) * 0.31)
  }
}
