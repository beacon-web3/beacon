import { expect, type BrowserContext, type Page } from '@playwright/test'

import { csrfToken } from '../auth/helpers'

export { csrfToken }

export const accountResponse = {
  account: {
    id: 1,
    email: 'curator@example.com',
    username: 'curatorone',
    display_name: 'Curator One',
    wallet_address: null,
    reputation_score: 0,
    account_credit: '0'
  }
}

export const anonymousAuthResponse = { detail: 'Not authenticated.' }

export const categories = [
  { id: 1, name: 'Science Fiction', slug: 'science-fiction', content_type: 'BOOK' },
  { id: 2, name: 'Fantasy', slug: 'fantasy', content_type: 'BOOK' }
]

export const leftHandOfDarkness = {
  id: 42,
  title: 'The Left Hand of Darkness',
  creator_names: 'Ursula K. Le Guin',
  content_type: 'BOOK',
  page_type: 'STANDALONE_WORK',
  status: 'ACTIVE',
  support_count: 3,
  categories: [categories[0]],
  cover_image_url: null,
  created_at: '2026-01-15T10:00:00Z'
}

export const theFifthSeason = {
  id: 43,
  title: 'The Fifth Season',
  creator_names: 'N. K. Jemisin',
  content_type: 'BOOK',
  page_type: 'RECOGNIZED_SERIES',
  status: 'ACTIVE',
  support_count: 1,
  categories: [categories[1]],
  cover_image_url: null,
  created_at: '2026-01-20T10:00:00Z'
}

export const detailRecommendation = {
  ...leftHandOfDarkness,
  creator: { username: 'curatorone', display_name: 'Curator One', avatar_url: null },
  current_recommender: null,
  title_normalized: 'the left hand of darkness',
  creator_names_normalized: 'ursula k le guin',
  description: 'A lone envoy on a world of eternal winter.',
  external_reference_url: 'https://example.org/left-hand',
  metadata: {},
  release_year: 1969,
  language: 'English',
  runtime_minutes: null,
  season_count: null,
  episode_count: null,
  platform: '',
  edition_format: '',
  is_canonical: true,
  duplicate_risk_status: 'LOW_RISK',
  review_status: 'NOT_REQUIRED',
  recommendation_cycle_number: 1,
  activated_at: null,
  deactivated_at: null,
  last_support_at: null,
  on_chain_program_account: null,
  on_chain_recommendation_seed: null,
  updated_at: '2026-01-15T10:00:00Z'
}

export const supportsEnvelope = {
  results: [
    {
      id: 1,
      supporter_number: 1,
      amount_lamports: 10_000_000,
      recommendation_cycle_number: 1,
      created_at: '2026-01-16T09:00:00Z'
    }
  ],
  count: 3,
  page: 1,
  page_size: 10
}

export const badgesEnvelope = { results: [], count: 0, page: 1, page_size: 20 }

export const bookmarksEnvelope = { results: [], count: 0, page: 1, page_size: 100 }

export function listEnvelope(results: object[]) {
  return { results, count: results.length, page: 1, page_size: 20 }
}

export function jsonResponse(body: unknown, status = 200) {
  return { contentType: 'application/json', status, body: JSON.stringify(body) }
}

/** Playwright route matcher for an exact API pathname (query string ignored). */
export function apiRoute(pathname: string) {
  return (url: URL) => url.pathname === pathname
}

/**
 * Navigate to `path` and wait until the client app is fully interactive.
 *
 * Route mocks only cover browser requests, so data fetching and in-app
 * navigation must happen in the browser. `__vue_app__` appears as soon as
 * `mount()` returns, but Nuxt loads the layout as an async chunk — clicking a
 * link before the layout hydrates falls back to a full page load whose SSR
 * fetch the mocks cannot intercept. The layout's account check
 * (GET /api/auth/me/) fires from its `onMounted`, so waiting for its response
 * proves the header is hydrated and click handlers are attached.
 */
export async function gotoHydrated(page: Page, path = '/') {
  const accountReady = page
    .waitForResponse(response => response.url().includes('/api/auth/me/'), { timeout: 15_000 })
    .catch(() => null)

  await page.goto(path)

  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt') as
      | (HTMLElement & { __vue_app__?: unknown })
      | null
    return Boolean(root?.__vue_app__)
  })

  await accountReady
}

/** Sets the CSRF cookie so unsafe apiFetch calls carry the X-CSRFToken header. */
export async function prepareRecommendationsPage(context: BrowserContext) {
  await context.addCookies([
    {
      name: 'csrftoken',
      value: csrfToken,
      url: 'http://127.0.0.1:3000'
    }
  ])
}

// The homepage hides the header while the hero scene fills the screen and
// slides it in once the scene is scrolled past.
export async function revealHomeHeader(page: Page) {
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.5))
  await expect(page.getByRole('banner')).toBeVisible()
}
