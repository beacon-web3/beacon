import { expect, test } from '@playwright/test'

import { accountResponse, jsonResponse } from './recommendations/helpers'

test('home page loads', async ({ page }) => {
  await page.goto('/')

  await expect(page).toHaveTitle(/Beacon/i)
  await expect(
    page.getByRole('heading', {
      name: 'Discover hidden literary gems before they trend.'
    })
  ).toBeVisible()

  // the header (with its log in link) appears once the scene is scrolled past
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.5))
  await expect(page.getByRole('link', { name: /join early access/i }).first()).toHaveAttribute(
    'href',
    '/signup'
  )
  await expect(page.getByRole('link', { name: /log in/i }).first()).toHaveAttribute(
    'href',
    '/login'
  )
})

test('home page fits narrow mobile screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/')

  await expect(
    page.getByText('Early book picks', { exact: true })
  ).toBeVisible()

  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )

  expect(horizontalOverflow).toBeLessThanOrEqual(0)
})

test('mobile menu opens with the navigation links and closes on navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })

  // The header layout hydrates as an async chunk; clicking the SSR-rendered
  // toggle before its handler attaches falls back to a full page load.
  // The layout's account check (GET /api/auth/me/) fires from its
  // onMounted, so waiting for its response proves the toggle is clickable.
  const accountReady = page
    .waitForResponse(response => response.url().includes('/api/auth/me/'), { timeout: 15_000 })
    .catch(() => null)

  await page.goto('/')
  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt') as
      | (HTMLElement & { __vue_app__?: unknown })
      | null
    return Boolean(root?.__vue_app__)
  })
  await accountReady

  // the header is hidden over the homepage scene until it is scrolled past
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.5))
  await page.getByRole('button', { name: 'Open menu' }).click()

  const menu = page.getByRole('dialog', { name: 'Navigation menu' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Discover' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'How it works' })).toBeVisible()

  await menu.getByRole('link', { name: 'Discover' }).click()

  await expect(page).toHaveURL(/\/recommendations$/)
  await expect(menu).toBeHidden()
})

test('signed-in mobile menu lists the account actions in the panel', async ({ page }) => {
  await page.route('**/api/auth/me/', async (route) => {
    await route.fulfill(jsonResponse(accountResponse))
  })

  await page.setViewportSize({ width: 390, height: 844 })

  const accountReady = page
    .waitForResponse(response => response.url().includes('/api/auth/me/'), { timeout: 15_000 })
    .catch(() => null)

  await page.goto('/')
  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt') as
      | (HTMLElement & { __vue_app__?: unknown })
      | null
    return Boolean(root?.__vue_app__)
  })
  await accountReady

  // the header is hidden over the homepage scene until it is scrolled past
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.5))
  await page.getByRole('button', { name: 'Open menu' }).click()

  const menu = page.getByRole('dialog', { name: 'Navigation menu' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Create' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Dashboard' })).toBeVisible()
  await expect(menu.getByRole('button', { name: 'Log out' })).toBeVisible()

  // The utility actions collapse into the panel below the lg breakpoint;
  // the top bar keeps only the essentials.
  const banner = page.getByRole('banner')
  await expect(banner.getByRole('link', { name: 'Dashboard' })).toHaveCount(0)
  await expect(banner.getByRole('button', { name: 'Log out' })).toHaveCount(0)
})

test('beacon hero plays by itself, lights the logo and never replays', async ({ page }) => {
  await page.goto('/')

  const scene = page.locator('section.beacon-scene')
  await expect(scene.locator('canvas')).toHaveCount(1)
  await expect(scene.getByRole('img', { name: 'Beacon' })).toBeVisible()

  // The scene starts on its own a moment after load (no click needed) and
  // never blocks scrolling; the control reports that it is playing.
  await expect(scene.getByRole('button', { name: 'The Beacon animation is playing' })).toBeVisible()

  // The header is hidden while the scene fills the screen.
  const homeLink = page.getByRole('link', { name: 'Beacon home' })
  await expect(homeLink).toBeHidden()

  // The run ends with the payoff line, and a finished scene stays finished.
  const payoff = scene.locator('.beacon-scene-message')
  await expect(payoff).toHaveClass(/is-visible/, { timeout: 40_000 })
  await expect(payoff).toContainText('Together, we can light the way.')
  const control = scene.getByRole('button', { name: 'The Beacon animation is playing' })
  await expect(control).toBeDisabled()
  await scene.click({ force: true })
  await page.waitForTimeout(300)
  await expect(payoff).toHaveClass(/is-visible/)

  // The finished scene offers two calls to action under the message.
  await expect(scene.getByRole('link', { name: 'Join early access' })).toHaveAttribute('href', '/signup')
  const about = scene.getByRole('link', { name: 'See what Beacon is' })
  await expect(about).toBeVisible()

  // "See what Beacon is" scrolls past the scene to the section about Beacon,
  // which slides the header in; it stays when the visitor scrolls back up.
  await about.click()
  await expect(page.locator('#about')).toBeInViewport()
  await expect(homeLink).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(600)
  await expect(homeLink).toBeVisible()
})

test('beacon hero shows the finished scene for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')

  const payoff = page.locator('section.beacon-scene .beacon-scene-message')
  await expect(payoff).toHaveClass(/is-visible/)
  await expect(page.locator('section.beacon-scene .logo-route').first()).toHaveCSS('visibility', 'visible')
  // the name under the logo is fully revealed too
  await expect(page.locator('section.beacon-scene .beacon-scene-name')).toHaveCSS('--p', '1.0000')
})

test('french home page loads with ltr direction', async ({ page }) => {
  await page.goto('/fr')

  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(
    page.getByRole('heading', {
      name: /Découvrez des pépites littéraires avant qu'elles ne deviennent tendance\./
    })
  ).toBeVisible()
})
