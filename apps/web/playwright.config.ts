import { defineConfig, devices } from '@playwright/test'

const captchaSecret = process.env.NUXT_CAPTCHA_SECRET ?? 'playwright-test-secret'
process.env.NUXT_CAPTCHA_SECRET = captchaSecret

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  reporter: 'html',
  // Parallel workers hitting a cold dev server can exceed the 5s default while
  // pages compile and the app hydrates. (Playwright ≥1.61 names the global
  // test timeout `timeout`; `testTimeout` is silently ignored.)
  expect: { timeout: 15_000 },
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry'
  },
  webServer: {
    // PORT=0 in apps/web/.env makes `nuxt dev` pick a random port; pin 3000 so
    // the health check below is deterministic (process env wins over .env).
    command: `PORT=3000 NUXT_CAPTCHA_SECRET=${captchaSecret} pnpm dev --host 127.0.0.1`,
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: false,
    timeout: 120_000
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
})
