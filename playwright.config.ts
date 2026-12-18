import { defineConfig } from '@playwright/test'
export default defineConfig({
  testMatch: '**/*.spec.ts',
  use: {
    channel: 'chrome',
    baseURL: 'http://127.0.0.1:5197',
    viewport: { width: 920, height: 610 },
  },
  webServer: {
    command: 'pnpm exec vite --host 127.0.0.1 --port 5197 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5197',
  },
})
