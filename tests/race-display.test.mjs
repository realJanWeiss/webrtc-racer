import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RaceDisplay } from '../src/race-display.ts'

test('exiting during fullscreen entry unwinds a late success without running entry effects', async t => {
  let resolveFullscreen
  const stage = {
    requestFullscreen: t.mock.fn(() => new Promise(resolve => {
      resolveFullscreen = () => {
        document.fullscreenElement = stage
        resolve()
      }
    })),
  }
  const onEnter = t.mock.fn()
  const lock = t.mock.fn(async () => {})
  const exitFullscreen = t.mock.fn(async () => {
    document.fullscreenElement = null
  })
  globalThis.matchMedia = () => ({ matches: true })
  globalThis.screen = { orientation: { lock } }
  globalThis.document = {
    documentElement: {},
    fullscreenEnabled: true,
    fullscreenElement: null,
    exitFullscreen,
  }
  t.after(() => {
    delete globalThis.matchMedia
    delete globalThis.screen
    delete globalThis.document
  })

  const { fullscreen } = new RaceDisplay(stage)
  const entering = fullscreen.enter(stage, onEnter)
  assert.equal(stage.requestFullscreen.mock.callCount(), 1)

  await fullscreen.exit()
  assert.equal(exitFullscreen.mock.callCount(), 0)

  resolveFullscreen()
  await entering
  assert.equal(document.fullscreenElement, null)
  assert.equal(exitFullscreen.mock.callCount(), 1)
  assert.equal(onEnter.mock.callCount(), 0)
  assert.equal(lock.mock.callCount(), 0)
})
