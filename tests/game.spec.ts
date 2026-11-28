import { expect, test, type Locator, type Page } from '@playwright/test'

const stage = (page: Page) => page.locator('section[data-phase][data-track]')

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

test.describe('touch controls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('waits for landscape and supports simultaneous steering and throttle', async ({ page }) => {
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
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [leftThumb, rightThumb] })
    try {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...leftThumb, x: leftThumb.x + 16 }, rightThumb],
      })
      await expect(stick).toHaveAttribute('data-held', '')
      await expect(gas).toHaveAttribute('data-held', '')
      await expect.poll(() => stick.evaluate(node => node.style.getPropertyValue('--stick-offset'))).toBe('16px')
      await expect.poll(async () => Number(await page.locator('#speed').innerText())).toBeGreaterThan(10)
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await expect(stick).not.toHaveAttribute('data-held')
    await expect(gas).not.toHaveAttribute('data-held')
  })
})

test('two riders pair by QR and pasted reply, race, and handle a disconnect', async ({ page: host, browser, baseURL }) => {
  const viewport = { width: 900, height: 600 }
  await host.setViewportSize(viewport)
  const guestContext = await browser.newContext({ baseURL, viewport })
  try {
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

    await host.getByRole('combobox', { name: 'Strecke' }).selectOption('circuit')
    await host.getByRole('button', { name: 'Rennen starten' }).click()
    for (const page of [host, guest]) {
      await expect(stage(page)).toHaveAttribute('data-phase', 'racing', { timeout: 20_000 })
      await expect(stage(page)).toHaveAttribute('data-track', 'circuit')
    }
    await guest.bringToFront()
    await accelerate(guest)

    await host.bringToFront()
    await host.getByRole('button', { name: 'LAN-Rennen verlassen' }).click()
    await expect(guest.getByText('Die Verbindung zum Gastgeber wurde beendet.')).toBeVisible()
    await expect(stage(guest)).toHaveAttribute('data-phase', 'ready')
  } finally {
    await guestContext.close()
  }
})

test('a phone stays out of fullscreen until the host starts the race', async ({ page: host, browser, baseURL }) => {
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
  } finally {
    await guestContext.close()
  }
})

async function center(locator: Locator) {
  const bounds = await locator.boundingBox()
  if (!bounds) throw new Error('Touch target is unavailable')
  return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }
}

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
