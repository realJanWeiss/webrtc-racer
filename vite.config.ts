import { defineConfig } from 'vite'
import { lanHttps } from './dev/lan-https.ts'

export default defineConfig(({ command, isPreview }) => ({
  base: './',
  server: command === 'serve' && !isPreview ? { host: '0.0.0.0', https: lanHttps() } : undefined,
}))
