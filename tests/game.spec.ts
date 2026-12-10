import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

const stage = (page: Page) => page.locator('section[data-phase][data-track]')

async function configureRaceInteractions(context: BrowserContext) {
  // Reduce the WebGL drawing buffer at the same CSS viewport and touch scale.
  await context.addInitScript(() => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 0.5, configurable: true })
    Reflect.set(window, 'shortRaceCountdown', true)
  })
}

const interactionTest = test.extend({
  context: async ({ context }, use) => {
    await configureRaceInteractions(context)
    await use(context)
  },
})

async function expectGuestLobby(page: Page) {
  const main = page.getByRole('main')
  await expect(main.getByRole('region', { name: /LAN-Multiplayer|Antwort zeigen|Rennlobby/ })).toBeVisible()
  await expect(main.locator('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Strecke wählen' })).toHaveCount(0)
  await expect(page.locator('#start')).toHaveCount(0)
  await expect(page.locator('#wheel')).toHaveCount(0)
  await expect(stage(page)).toBeHidden()
}

async function accelerate(page: Page) {
  await page.keyboard.down('ArrowUp')
  try {
    await expect.poll(async () => Number(await page.locator('#speed').innerText())).toBeGreaterThan(10)
  } finally {
    await page.keyboard.up('ArrowUp')
  }
}

test('the production page loads at a subpath and defers the engine and lobby', async ({ page }) => {
  const engine = Promise.withResolvers<void>()
  await page.route('**/assets/game-controller-*.js', async route => {
    await engine.promise
    await route.continue()
  })
  let lobbyRequested = false
  page.on('request', request => {
    if (new URL(request.url()).pathname.includes('/assets/lan-dialog-content-')) lobbyRequested = true
  })

  const start = page.locator('#start')
  try {
    await page.goto('./')
    await expect(start).toBeDisabled()
    await expect(start).toHaveText(/wird geladen/)
    await expect(page.locator('#time')).toHaveText('00:00.000')
    await page.getByRole('button', { name: /Alpine Ring/ }).click()
    await expect(stage(page)).toHaveAttribute('data-track', 'circuit')
  } finally {
    engine.resolve()
  }

  await start.click()
  await expect(stage(page)).toHaveAttribute('data-phase', 'countdown')
  await expect(stage(page)).toHaveAttribute('data-phase', 'racing')
  await expect(stage(page)).toHaveAttribute('data-track', 'circuit')
  await accelerate(page)
  await page.keyboard.press('Escape')
  await expect(stage(page)).toHaveAttribute('data-phase', 'paused')
  const time = page.locator('#time')
  await expect(time).not.toHaveText('00:00.000')
  const pausedTime = await time.innerText()
  const resume = page.getByRole('button', { name: 'Weiterfahren' })
  await expect(resume).toBeFocused()
  const pausedSamples = await time.evaluate(async clock => {
    const samples = []
    for (let frame = 0; frame < 5; frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      samples.push(clock.textContent)
    }
    return samples
  })
  expect(pausedSamples).toEqual(Array(5).fill(pausedTime))
  await resume.click()
  await expect(stage(page)).toHaveAttribute('data-phase', 'racing')
  await expect(time).not.toHaveText(pausedTime)
  await page.getByRole('button', { name: 'Rennen pausieren' }).click()
  await page.getByRole('button', { name: 'Zur Streckenauswahl' }).click()
  await expect(stage(page)).toHaveAttribute('data-phase', 'ready')
  await expect(time).toHaveText('00:00.000')
  await expect(page.getByRole('button', { name: /Alpine Ring/ })).toBeFocused()
  expect(lobbyRequested).toBe(false)

  await page.getByRole('button', { name: 'LAN-Multiplayer' }).click()
  await expect(page.getByRole('button', { name: /Spiel erstellen/ })).toBeVisible()
  expect(lobbyRequested).toBe(true)
})

interactionTest.describe('touch controls', () => {
  interactionTest.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  interactionTest('waits for landscape and keeps steering centered while holding throttle', async ({ page }) => {
    await page.goto('./')
    await page.locator('#start').tap()
    await expect(page.getByText('Dreh dein Handy')).toBeVisible()

    const touch = await page.context().newCDPSession(page)
    await touch.send('Emulation.setDeviceMetricsOverride', {
      width: 844,
      height: 390,
      deviceScaleFactor: 1,
      mobile: true,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    })
    await expect(page.getByText('Dreh dein Handy')).toBeHidden()
    await expect(stage(page)).toHaveAttribute('data-phase', 'racing')

    const stick = page.locator('#steering-stick')
    const gas = page.getByRole('button', { name: 'Gas geben' })
    const leftThumb = { ...await center(stick), id: 1 }
    const rightThumb = { ...await center(gas), id: 2 }
    const moveStick = async (distance: number, thumbOffset: string) => {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...leftThumb, x: leftThumb.x + distance }, rightThumb],
      })
      await expect.poll(() => stick.evaluate(node => node.style.getPropertyValue('--stick-offset'))).toBe(thumbOffset)
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [leftThumb, rightThumb] })
    try {
      await moveStick(16, '8px')
      await expect(stick).toHaveAttribute('data-held', '')
      await expect(gas).toHaveAttribute('data-held', '')
      await expect.poll(async () => Number(await page.locator('#speed').innerText())).toBeGreaterThan(10)
      await moveStick(84, '28px')
      await moveStick(60, '28px')
      await moveStick(16, '8px')
      await moveStick(0, '0px')
      await moveStick(-16, '-8px')
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await expect(stick).not.toHaveAttribute('data-held')
    await expect(gas).not.toHaveAttribute('data-held')
  })
})

interactionTest('two riders pair by QR and pasted reply, race, and handle a disconnect', async ({ page: host, browser, baseURL }) => {
  await host.addInitScript(() => {
    const send = RTCDataChannel.prototype.send
    RTCDataChannel.prototype.send = function (data: string) {
      const { type, sequence } = JSON.parse(data)
      if (type === 'snapshot') {
        if (sequence === 0 && this.label === 'webrtc-pairing' && this.ordered && this.maxRetransmits === null) {
          performance.mark('initial-snapshot')
        }
        if (sequence > 0 && this.label === 'webrtc-racer-positions' && !this.ordered && this.maxRetransmits === 0) {
          performance.mark('routine-snapshot')
        }
      }
      send.call(this, data)
    }
  })
  const viewport = { width: 900, height: 600 }
  await host.setViewportSize(viewport)
  const guestContext = await browser.newContext({ baseURL, viewport })
  try {
    await configureRaceInteractions(guestContext)
    await host.goto('./')
    await host.getByRole('button', { name: 'LAN-Multiplayer' }).click()
    await host.getByRole('button', { name: /Spiel erstellen/ }).click()
    const qr = host.getByRole('img', { name: 'QR-Code mit Einladungslink' })
    await expect(qr).toBeVisible()
    const invitation = await qr.evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL())

    const guest = await guestContext.newPage()
    await guest.goto('./')
    await guest.getByRole('button', { name: 'LAN-Multiplayer' }).click()
    await guest.getByRole('button', { name: /Spiel beitreten/ }).click()
    const camera = await useQrCamera(guest, invitation)
    await guest.getByRole('button', { name: 'Einladung scannen' }).click()
    await expect(guest.getByRole('heading', { name: 'Antwort zeigen' })).toBeVisible()
    await expectGuestLobby(guest)
    await expect(guest).toHaveURL(/#einladung=/)
    expect(await camera.evaluate(state => state.active())).toBe(false)
    await camera.dispose()

    await guest.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async () => { throw new Error('Clipboard unavailable') } },
      })
    })
    await guest.getByText('Ohne Kamera verbinden').click()
    await guest.getByRole('button', { name: 'Antwort kopieren' }).click()
    const reply = await guest.getByRole('textbox', { name: 'Antwort zum Kopieren' }).inputValue()
    expect(reply).toBeTruthy()

    await host.bringToFront()
    await host.getByText('Ohne Kamera verbinden').click()
    await host.getByRole('button', { name: 'Antwort einfügen' }).click()
    await host.getByRole('textbox', { name: 'Antwort des Gastes' }).fill(reply)
    await host.getByRole('button', { name: 'Antwort bestätigen' }).click()
    for (const page of [host, guest]) await expect(page.locator('#lan-roster li')).toHaveCount(2)
    await expectGuestLobby(guest)
    await expect(guest.getByRole('button', { name: 'Rennen starten' })).toBeHidden()

    await host.getByRole('combobox', { name: 'Strecke' }).selectOption('circuit')
    await host.getByRole('button', { name: 'Rennen starten' }).click()
    for (const page of [host, guest]) {
      await expect(stage(page)).toHaveAttribute('data-phase', 'racing', { timeout: 20_000 })
      await expect(stage(page)).toHaveAttribute('data-track', 'circuit')
    }
    await expect.poll(() => host.evaluate(() => performance.getEntriesByName('initial-snapshot').length)).toBeGreaterThan(0)
    await expect.poll(() => host.evaluate(() => performance.getEntriesByName('routine-snapshot').length)).toBeGreaterThan(0)
    await guest.bringToFront()
    await expect(stage(guest)).toBeVisible()
    await accelerate(guest)

    await host.bringToFront()
    await host.getByRole('button', { name: 'LAN-Rennen verlassen' }).click()
    await expect(guest.getByText('Die Verbindung zum Gastgeber wurde beendet.')).toBeVisible()
    await expectGuestLobby(guest)
    await expect(guest.getByRole('button', { name: /Einladung öffnen/ })).toBeVisible()
  } finally {
    await guestContext.close()
  }
})

interactionTest('a phone stays out of fullscreen until the host starts the race', async ({ page: host, browser, baseURL }) => {
  await host.addInitScript(() => {
    const send = RTCDataChannel.prototype.send
    RTCDataChannel.prototype.send = function (data: string) {
      if (Reflect.get(window, 'finishGuestRace')) {
        const message = JSON.parse(data)
        if (message.type === 'snapshot' && message.phase === 'racing') {
          for (const rider of message.riders) rider.finish = message.time
          data = JSON.stringify(message)
        }
      }
      send.call(this, data)
    }
  })
  await host.goto('./')
  await host.getByRole('button', { name: 'LAN-Multiplayer' }).click()
  await host.getByRole('button', { name: /Spiel erstellen/ }).click()
  await expect(host.getByRole('img', { name: 'QR-Code mit Einladungslink' })).toBeVisible()
  await host.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', { value: async () => { throw new Error('Clipboard unavailable') } })
  })
  await host.getByText('Ohne Kamera verbinden').click()
  await host.getByRole('button', { name: 'Link kopieren' }).click()
  const invitation = await host.getByRole('textbox', { name: 'Einladungslink zum Kopieren' }).inputValue()

  const guestContext = await browser.newContext({ baseURL, hasTouch: true, viewport: { width: 390, height: 844 } })
  try {
    await configureRaceInteractions(guestContext)
    await guestContext.addInitScript(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', { value: async () => { throw new Error('Clipboard unavailable') } })
      const requestFullscreen = Element.prototype.requestFullscreen
      Element.prototype.requestFullscreen = function () {
        performance.mark('fullscreen-request')
        if (performance.getEntriesByName('fullscreen-request').length === 1) {
          return Promise.reject(new DOMException('User activation required', 'NotAllowedError'))
        }
        return requestFullscreen.call(this)
      }
      Object.defineProperty(screen.orientation, 'lock', { value: async (mode: string) => {
        performance.mark(`orientation-lock-${mode}`)
      } })
    })
    const guest = await guestContext.newPage()
    await guest.goto(invitation)
    await expectGuestLobby(guest)
    await expect(guest.getByRole('button', { name: /Spiel erstellen/ })).toHaveCount(0)
    await guest.getByRole('button', { name: /Spiel beitreten/ }).tap()
    await expect(guest.getByRole('heading', { name: 'Antwort zeigen' })).toBeVisible()
    await guest.getByText('Ohne Kamera verbinden').tap()
    await guest.getByRole('button', { name: 'Antwort kopieren' }).tap()
    const reply = await guest.getByRole('textbox', { name: 'Antwort zum Kopieren' }).inputValue()

    await host.bringToFront()
    await host.getByRole('button', { name: 'Antwort einfügen' }).click()
    await host.getByRole('textbox', { name: 'Antwort des Gastes' }).fill(reply)
    await host.getByRole('button', { name: 'Antwort bestätigen' }).click()
    await expect(guest.locator('#lan-roster li')).toHaveCount(2)
    const fullscreenRequests = () => guest.evaluate(() => performance.getEntriesByName('fullscreen-request').length)
    const landscapeRequests = () => guest.evaluate(() => performance.getEntriesByName('orientation-lock-landscape').length)
    expect(await fullscreenRequests()).toBe(0)
    expect(await landscapeRequests()).toBe(0)

    await host.getByRole('button', { name: 'Rennen starten' }).click()
    await expect(guest.getByRole('heading', { name: 'Dreh dein Handy' })).toBeVisible()
    await expect.poll(fullscreenRequests).toBe(1)
    await guest.bringToFront()
    await guest.getByRole('button', { name: 'Querformat im Vollbild öffnen' }).tap()
    await expect.poll(() => stage(guest).evaluate(node => document.fullscreenElement === node)).toBe(true)
    await expect.poll(fullscreenRequests).toBe(2)
    await expect.poll(landscapeRequests).toBe(2)

    await host.evaluate(() => Reflect.set(window, 'finishGuestRace', true))
    await guest.getByRole('button', { name: 'Zur LAN-Lobby' }).tap()
    await expectGuestLobby(guest)
    await expect(guest.getByRole('heading', { name: 'Rennlobby' })).toBeVisible()
    await expect.poll(() => guest.evaluate(() => document.fullscreenElement === null)).toBe(true)
  } finally {
    await guestContext.close()
  }
})

async function center(locator: Locator) {
  const bounds = await locator.boundingBox()
  if (!bounds) throw new Error('Touch target is unavailable')
  return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }
}

interactionTest('a paired phone sends tilt and pedals to the single-player race', async ({ page: host, browser, baseURL }) => {
  await host.clock.install()
  await host.setViewportSize({ width: 820, height: 510 })
  await host.addInitScript(() => {
    // Keep the software-rendered race at the test viewport size.
    Element.prototype.requestFullscreen = async () => { throw new DOMException('Unavailable', 'NotAllowedError') }
    const arc = CanvasRenderingContext2D.prototype.arc
    CanvasRenderingContext2D.prototype.arc = function (x, y, radius, start, end, counterclockwise) {
      if (this.canvas.id === 'map' && radius === 5.4) Reflect.set(window, 'playerMapY', y)
      arc.call(this, x, y, radius, start, end, counterclockwise)
    }
  })
  const phoneContext = await browser.newContext({ baseURL, hasTouch: true, viewport: { width: 390, height: 844 } })
  try {
    await phoneContext.addInitScript(() => {
      let fullscreen: Element | null = null
      Object.defineProperty(document, 'fullscreenElement', { get: () => fullscreen })
      Element.prototype.requestFullscreen = async function () {
        if (!navigator.userActivation.isActive) throw new DOMException('Activation required', 'NotAllowedError')
        fullscreen = this
        document.dispatchEvent(new Event('fullscreenchange'))
      }
      document.exitFullscreen = async () => {
        fullscreen = null
        document.dispatchEvent(new Event('fullscreenchange'))
      }
      Object.defineProperty(screen.orientation, 'lock', { value: async (mode: string) => {
        performance.mark(`orientation-lock-${mode}`)
      } })
      Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {
        value: async () => navigator.userActivation.isActive ? 'granted' : 'denied',
      })
      const send = RTCDataChannel.prototype.send
      RTCDataChannel.prototype.send = function (data: string) {
        const message = JSON.parse(data)
        if (message.type === 'input') {
          if (Reflect.get(window, 'dropWheelInput')) return
          Reflect.set(window, 'wheelControls', message.controls)
        }
        send.call(this, data)
      }
    })
    await host.goto('./')
    const header = host.getByRole('banner')
    await expect(header.getByRole('button', { name: 'Steuerung' })).toBeVisible()
    await header.getByRole('button', { name: 'Handy als Lenkrad' }).click()
    await expect(host.getByRole('heading', { name: 'Handy als Lenkrad verbinden' })).toBeVisible()
    await host.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', { value: async () => { throw new Error('Clipboard unavailable') } })
    })
    await host.getByText('Ohne Kamera verbinden').click()
    await host.getByRole('button', { name: 'Link kopieren' }).click()
    const invitation = await host.getByRole('textbox', { name: 'Einladungslink zum Kopieren' }).inputValue()
    const phone = await phoneContext.newPage()
    await phone.goto(invitation)
    await phone.getByRole('button', { name: /Als Lenkrad verbinden/ }).tap()
    await expect(stage(phone)).toHaveCount(0)
    await expect(phone.getByRole('heading', { name: 'Strecke wählen' })).toHaveCount(0)
    const replyQr = phone.getByRole('img', { name: 'QR-Code mit Antwort' })
    await expect(replyQr).toBeVisible()
    const reply = await replyQr.evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL())

    await host.bringToFront()
    const camera = await useQrCamera(host, reply)
    await host.getByRole('button', { name: 'Antwort scannen' }).click()
    await expect(host.getByRole('heading', { name: 'Handy verbunden' })).toBeVisible()
    await camera.dispose()
    await expect(host.locator('#lan-roster li')).toHaveCount(0)

    const gas = phone.getByRole('button', { name: 'Gas', exact: true })
    const brake = phone.getByRole('button', { name: 'Bremse', exact: true })
    await expect(gas).toBeHidden()
    await phone.getByRole('button', { name: 'Bewegungssteuerung aktivieren' }).tap()
    await expect(host.locator('#lan-dialog')).toBeHidden()
    await expect.poll(() => phone.evaluate(() => document.fullscreenElement?.getAttribute('aria-labelledby'))).toBe('lan-title')
    await expect.poll(() => phone.evaluate(() => performance.getEntriesByName('orientation-lock-landscape').length)).toBe(1)
    await phone.setViewportSize({ width: 844, height: 390 })
    await expect.poll(() => phone.evaluate(() => matchMedia('(orientation: landscape)').matches)).toBe(true)
    const tilt = (gamma: number) => phone.evaluate(gamma => {
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: 55, gamma }))
    }, gamma)
    const phoneControls = () => phone.evaluate(() => Reflect.get(window, 'wheelControls'))
    await phone.evaluate(async () => {
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: 55, gamma: 50 }))
      await new Promise(resolve => setTimeout(resolve, 100))
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: 55, gamma: 0 }))
    })
    await expect(async () => {
      await tilt(0)
      await expect(gas).toBeEnabled({ timeout: 750 })
    }).toPass({ timeout: 5000 })
    await tilt(-50)
    await expect.poll(async () => (await phoneControls())?.steering).toBeLessThan(-0.5)
    await tilt(50)
    await expect.poll(async () => (await phoneControls()).steering).toBeGreaterThan(0.5)
    await phone.getByRole('button', { name: 'Lenkrad zentrieren' }).tap()
    await expect.poll(async () => (await phoneControls()).steering).toBe(0)

    await host.bringToFront()
    const connected = host.getByText('Handy verbunden', { exact: true })
    await expect(connected).toBeVisible()
    await host.getByRole('button', { name: 'Einzelrennen' }).click()
    await expect(stage(host)).toHaveAttribute('data-phase', 'racing', { timeout: 20_000 })
    await expect(connected).toBeVisible()
    const pause = phone.getByRole('button', { name: 'Rennen pausieren' })
    const [left, middle, right] = await Promise.all([center(brake), center(pause), center(gas)])
    expect([left.x, middle.x, right.x]).toEqual([211, 422, 633])
    expect([left.y, middle.y, right.y]).toEqual([195, 195, 195])
    const touch = await phoneContext.newCDPSession(phone)
    const speed = async () => Number(await host.locator('#speed').innerText())
    await tilt(50)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await center(gas)] })
    await expect.poll(speed).toBeGreaterThan(20)
    const mapY = () => host.evaluate(() => Reflect.get(window, 'playerMapY') as number)
    const straightY = await mapY()
    await tilt(-50)
    await expect.poll(mapY).toBeGreaterThan(straightY + 2)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(phoneControls).toMatchObject({ gas: false, brake: false })
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [await center(brake)],
    })
    await expect.poll(phoneControls).toMatchObject({ gas: false, brake: true })
    await expect.poll(speed).toBeLessThan(5)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    await pause.tap()
    await expect(stage(host)).toHaveAttribute('data-phase', 'paused')
    await phone.getByRole('button', { name: 'Rennen fortsetzen' }).tap()
    await expect(stage(host)).toHaveAttribute('data-phase', 'racing')
    await phone.evaluate(() => Reflect.set(window, 'dropWheelInput', true))
    await host.clock.fastForward(4001)
    await expect(stage(host)).toHaveAttribute('data-phase', 'paused')
    await expect(host.getByText('Die Verbindung zum Handy wurde unterbrochen. Das Rennen ist pausiert.')).toBeVisible()
    await expect(phone.getByText(/Scanne auf dem Spielbildschirm einen neuen QR-Code/)).toBeVisible()
    await host.getByRole('button', { name: 'Handy erneut verbinden' }).click()
    await expect(host.getByRole('heading', { name: 'Handy als Lenkrad verbinden' })).toBeVisible()
    await host.getByRole('button', { name: /Schließen/ }).click()
    await expect(stage(host)).toHaveAttribute('data-phase', 'paused')
    await host.getByRole('button', { name: 'Ohne Handy weiterfahren' }).click()
    await expect(stage(host)).toHaveAttribute('data-phase', 'racing')
  } finally {
    await phoneContext.close()
  }
})

async function useQrCamera(page: Page, imageUrl: string) {
  return page.evaluateHandle(async url => {
    const picture = new Image()
    picture.src = url
    await picture.decode()
    const canvas = document.createElement('canvas')
    canvas.width = picture.width
    canvas.height = picture.height
    const ctx = canvas.getContext('2d')!
    let stream: MediaStream | undefined
    navigator.mediaDevices.getUserMedia = async () => {
      const capture = canvas.captureStream(8)
      stream = capture
      const frames = window.setInterval(() => {
        if (capture.active) ctx.drawImage(picture, 0, 0)
        else window.clearInterval(frames)
      }, 80)
      return capture
    }
    return { active: () => stream?.active }
  }, imageUrl)
}
