import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import {
  accountResponse,
  anonymousAuthResponse,
  apiRoute,
  badgesEnvelope,
  bookmarksEnvelope,
  categories,
  csrfToken,
  detailRecommendation,
  gotoHydrated,
  revealHomeHeader,
  jsonResponse,
  leftHandOfDarkness,
  listEnvelope,
  prepareRecommendationsPage,
  supportsEnvelope,
  theFifthSeason
} from './helpers'

const allRecommendations = [leftHandOfDarkness, theFifthSeason]

test.beforeEach(async ({ context, page }) => {
  await prepareRecommendationsPage(context)

  await page.route(apiRoute('/api/categories/'), async (route) => {
    await route.fulfill(jsonResponse(categories))
  })

  await page.route(apiRoute('/api/recommendations/'), async (route) => {
    await route.fulfill(jsonResponse(listEnvelope(allRecommendations)))
  })

  await page.route(apiRoute('/api/recommendations/42/supports/'), async (route) => {
    await route.fulfill(jsonResponse(supportsEnvelope))
  })

  await page.route(apiRoute('/api/recommendations/42/badges/'), async (route) => {
    await route.fulfill(jsonResponse(badgesEnvelope))
  })
})

/**
 * Route mocks only cover browser requests, so the detail page is reached
 * through client-side navigation: home → discovery list → card link.
 */
async function openDetailFromList(page: Page) {
  await gotoHydrated(page)
  await revealHomeHeader(page)
  await page.getByRole('banner').getByRole('link', { name: 'Discover', exact: true }).click()
  await expect(page).toHaveURL(/\/recommendations$/)

  await page.getByRole('heading', { name: 'The Left Hand of Darkness' }).click()
  await expect(page).toHaveURL(/\/recommendations\/42$/)
}

test('anonymous detail view is read-only and prompts to log in for bookmarks', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(anonymousAuthResponse, 401))
  })

  // Anonymous requests receive the summary shape (no creator/description).
  await page.route(apiRoute('/api/recommendations/42/'), async (route) => {
    await route.fulfill(jsonResponse({ recommendation: leftHandOfDarkness }))
  })

  await openDetailFromList(page)

  await expect(
    page.getByRole('heading', { level: 1, name: 'The Left Hand of Darkness' })
  ).toBeVisible()
  await expect(page.getByText('3 supporters')).toBeVisible()
  await expect(
    page.getByText('Each support contribution is a fixed 0.01 SOL.', { exact: false })
  ).toBeVisible()

  await expect(
    page.getByText('Log in to bookmark this recommendation and keep your own discovery list.')
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Log in to bookmark' })).toHaveAttribute(
    'href',
    // vue-router re-serializes the query with encodeURI semantics; the login
    // page reads the decoded path either way.
    '/login?redirect=/recommendations/42'
  )
  await expect(page.getByRole('button', { name: 'Bookmark', exact: true })).toHaveCount(0)
})

test('authenticated user can toggle the bookmark on the detail page', async ({ page }) => {
  let bookmarkPosts = 0
  let bookmarkDeletes = 0

  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(accountResponse))
  })

  await page.route(apiRoute('/api/recommendations/42/'), async (route) => {
    await route.fulfill(jsonResponse({ recommendation: detailRecommendation }))
  })

  await page.route(apiRoute('/api/accounts/me/bookmarks/'), async (route) => {
    await route.fulfill(jsonResponse(bookmarksEnvelope))
  })

  await page.route(apiRoute('/api/recommendations/42/bookmark/'), async (route) => {
    const request = route.request()

    if (request.method() === 'POST') {
      bookmarkPosts += 1
      expect(request.headers()['x-csrftoken']).toBe(csrfToken)
      expect(request.headers()['idempotency-key']).toBeTruthy()
      await route.fulfill(
        jsonResponse(
          { id: 1, recommendation: { id: 42 }, created_at: '2026-01-16T09:00:00Z' },
          201
        )
      )
      return
    }

    expect(request.method()).toBe('DELETE')
    bookmarkDeletes += 1
    await route.fulfill({ status: 204 })
  })

  await openDetailFromList(page)

  const toggle = page.getByRole('button', { name: 'Bookmark', exact: true })
  await expect(toggle).toBeVisible()

  await toggle.click()
  await expect(page.getByRole('button', { name: 'Bookmarked', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Bookmarked', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Bookmark', exact: true })).toBeVisible()

  expect(bookmarkPosts).toBe(1)
  expect(bookmarkDeletes).toBe(1)
})

test('a missing recommendation renders the not-found state', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(anonymousAuthResponse, 401))
  })

  await page.route(apiRoute('/api/recommendations/42/'), async (route) => {
    await route.fulfill(jsonResponse({ detail: 'Not found.' }, 404))
  })

  await openDetailFromList(page)

  await expect(page.getByText('Recommendation not found.')).toBeVisible()
  await expect(
    page.getByText('This page does not exist or is no longer available.')
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to recommendations' })).toHaveAttribute(
    'href',
    '/recommendations'
  )
})
