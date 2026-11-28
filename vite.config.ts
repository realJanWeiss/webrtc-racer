import { defineConfig } from 'vite'
import { lanHttps } from './dev/lan-https.ts'

export default defineConfig(({ command, mode, isPreview }) => ({
  base: './',
  server: command === 'serve' && mode === 'lan' && !isPreview ? { https: lanHttps() } : undefined,
}))
