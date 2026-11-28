import { defineConfig } from 'vite'
import { lanHttps } from './dev/lan-https.ts'

export default defineConfig(({ command, isPreview }) => ({
  base: './',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
          ],
        },
      },
    },
  },
  server: command === 'serve' && !isPreview ? { host: '0.0.0.0', https: lanHttps() } : undefined,
}))
