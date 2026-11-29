import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4179/games/moto/'
const buildDir = 'node_modules/.cache/webrtc-racer'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    browserName: 'chromium',
    trace: { mode: 'retain-on-failure', screenshots: false },
    launchOptions: {
      args: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--disable-features=WebRtcHideLocalIpsWithMdns',
      ],
    },
  },
  webServer: {
    command: `pnpm build --mode playwright --outDir ${buildDir} && pnpm preview --outDir ${buildDir} --host 127.0.0.1 --port 4179 --strictPort --base /games/moto/`,
    url: baseURL,
    timeout: 30_000,
  },
})
