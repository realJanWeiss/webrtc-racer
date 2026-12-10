export async function scanQrCode(video: HTMLVideoElement, signal: AbortSignal, onPreview: () => void) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  })
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    stream.getTracks().forEach(track => track.stop())
    if (video.srcObject === stream) video.srcObject = null
  }
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', stop, { once: true })
    video.srcObject = stream
    onPreview()
    await video.play()
    const { default: decode } = await import('jsqr')
    signal.throwIfAborted()

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    return await new Promise<string>((resolve, reject) => {
      let timer: number
      function abort() {
        window.clearTimeout(timer)
        reject(signal.reason)
      }
      function read() {
        try {
          if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
              canvas.width = video.videoWidth
              canvas.height = video.videoHeight
            }
            ctx.drawImage(video, 0, 0)
            const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const code = decode(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })
            if (code) {
              signal.removeEventListener('abort', abort)
              resolve(code.data)
              return
            }
          }
          timer = window.setTimeout(read, 160)
        } catch (error) {
          signal.removeEventListener('abort', abort)
          reject(error)
        }
      }
      signal.addEventListener('abort', abort, { once: true })
      read()
    })
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
  }
}
