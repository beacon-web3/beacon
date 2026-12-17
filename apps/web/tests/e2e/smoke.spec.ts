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

test('beacon scene plays on click and does not replay once finished', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt') as
      | (HTMLElement & { __vue_app__?: unknown })
      | null
    return Boolean(root?.__vue_app__)
  })

  const scene = page.locator('section.beacon-scene')
  await expect(scene.locator('canvas')).toHaveCount(1)

  const bushes = scene.locator('img[src="/img/bushes-fg.webp"]')
  await expect(bushes).toBeVisible()
  await expect
    .poll(() => bushes.evaluate(img => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)

  // The whole section is the control: clicking plays the sequence, and the
  // control disables itself while it runs (the demo's visible button,
  // removed here, did the same).
  //
  // The section's SSR markup exists before Vue binds @click — the index
  // page hydrates asynchronously — so a click landing in that window is
  // silently lost. Click and verify, retrying until the handler attaches
  // and the sequence locks the control.
  const playButton = scene.getByRole('button', { name: 'Play the Beacon animation' })
  await expect
    .poll(async () => {
      if (await playButton.isDisabled()) return true
      await playButton.click()
      return playButton.isDisabled()
    }, { timeout: 15_000 })
    .toBe(true)

  // The run ends on 'done': the payoff line fades in with its full stop and
  // the control stays locked — a finished scene must not replay on click.
  const payoff = scene.locator('.beacon-scene-message')
  await expect(payoff).toHaveClass(/opacity-100/, { timeout: 20_000 })
  await expect(payoff).toContainText('Together, we can light the way.')
  await expect(playButton).toBeDisabled()

  await scene.click({ force: true })
  await page.waitForTimeout(300)
  await expect(payoff).toHaveClass(/opacity-100/)
  await expect(playButton).toBeDisabled()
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
