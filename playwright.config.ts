import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:1420'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || 'chrome',
    viewport: { width: 1360, height: 860 },
    locale: 'pt-BR',
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
  },
  reporter: 'list',
  workers: 2,
  webServer: { command: 'npm run dev', url: baseURL, reuseExistingServer: true, timeout: 60_000 },
})
