import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import {
  anonymousAuthResponse,
  apiRoute,
  categories,
  jsonResponse,
  leftHandOfDarkness,
  listEnvelope,
  gotoHydrated,
  revealHomeHeader,
  prepareRecommendationsPage,
  theFifthSeason
} from './helpers'

const allRecommendations = [leftHandOfDarkness, theFifthSeason]

test.beforeEach(async ({ context, page }) => {
  await prepareRecommendationsPage(context)

  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(anonymousAuthResponse, 401))
  })

  await page.route(apiRoute('/api/categories/'), async (route) => {
    await route.fulfill(jsonResponse(categories))
  })

  await page.route(apiRoute('/api/recommendations/'), async (route) => {
    const url = new URL(route.request().url())
    const category = url.searchParams.get('category')
    const search = url.searchParams.get('search')?.toLowerCase()

    let results = allRecommendations

    if (category) {
      results = results.filter(entry =>
        entry.categories.some(item => item.slug === category)
      )
    }

    if (search) {
      results = results.filter(
        entry =>
          entry.title.toLowerCase().includes(search)
          || entry.creator_names.toLowerCase().includes(search)
      )
    }

    await route.fulfill(jsonResponse(listEnvelope(results)))
  })
})

/**
 * The list page fetches through `useAsyncData`, whose first pass runs on the
 * server for a direct page load — route mocks only cover browser requests, so
 * the tests reach the list through client-side navigation from the home page.
 */
async function openDiscoveryFromHome(page: Page) {
  await gotoHydrated(page)
  await revealHomeHeader(page)
  await page.getByRole('banner').getByRole('link', { name: 'Discover', exact: true }).click()
  await expect(page).toHaveURL(/\/recommendations$/)
}

test('discovery list loads recommendations from the api', async ({ page }) => {
  await openDiscoveryFromHome(page)

  await expect(
    page.getByRole('heading', { level: 1, name: 'Book recommendations' })
  ).toBeVisible()

  await expect(page.getByRole('heading', { name: 'The Left Hand of Darkness' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The Fifth Season' })).toBeVisible()

  await expect(page.getByText('By Ursula K. Le Guin')).toBeVisible()
  await expect(page.getByText('Showing 1–2 of 2')).toBeVisible()
})

test('category filter narrows the results', async ({ page }) => {
  await openDiscoveryFromHome(page)

  await expect(page.getByRole('heading', { name: 'The Left Hand of Darkness' })).toBeVisible()

  await page.getByRole('combobox').filter({ hasText: 'All categories' }).click()
  await page.getByRole('option', { name: 'Fantasy', exact: true }).click()

  await expect(page).toHaveURL(/category=fantasy/)
  await expect(page.getByRole('heading', { name: 'The Fifth Season' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The Left Hand of Darkness' })).toHaveCount(0)
})

test('search filters after the minimum length and hints below it', async ({ page }) => {
  await openDiscoveryFromHome(page)

  const search = page.getByPlaceholder('Title or curator name')

  await search.fill('gu')
  await expect(page.getByText('Search needs at least 3 characters.')).toBeVisible()
  await expect(page).not.toHaveURL(/search=/)

  await search.fill('guin')
  await expect(page).toHaveURL(/search=guin/)
  await expect(page.getByRole('heading', { name: 'The Left Hand of Darkness' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The Fifth Season' })).toHaveCount(0)
})

test('french locale renders the translated discovery page', async ({ page }) => {
  await gotoHydrated(page, '/fr')
  await revealHomeHeader(page)
  await page.getByRole('banner').getByRole('link', { name: 'Découvrir', exact: true }).click()
  await expect(page).toHaveURL(/\/fr\/recommendations$/)

  await expect(
    page.getByRole('heading', { level: 1, name: 'Recommandations de livres' })
  ).toBeVisible()
  await expect(page.getByPlaceholder('Titre ou nom du curateur')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The Left Hand of Darkness' })).toBeVisible()
})
