import { expect, test } from '@playwright/test'

import { prepareAuthPage, validPassword } from '../auth/helpers'
import {
  accountResponse,
  anonymousAuthResponse,
  apiRoute,
  badgesEnvelope,
  bookmarksEnvelope,
  categories,
  csrfToken,
  detailRecommendation,
  jsonResponse,
  leftHandOfDarkness,
  prepareRecommendationsPage,
  supportsEnvelope
} from './helpers'

/**
 * The create page re-fetches the account on the client (the SSR pass cannot
 * carry the session cookie to the API), so route mocks cover the whole flow:
 * session check, form categories, creation, and the post-redirect detail page.
 */
test.beforeEach(async ({ context, page }) => {
  await prepareRecommendationsPage(context)

  await page.route(apiRoute('/api/categories/'), async (route) => {
    await route.fulfill(jsonResponse(categories))
  })

  await page.route(apiRoute('/api/accounts/me/bookmarks/'), async (route) => {
    await route.fulfill(jsonResponse(bookmarksEnvelope))
  })
})

test('anonymous access to the create page redirects to login', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(anonymousAuthResponse, 401))
  })

  await page.goto('/recommendations/create')

  await expect(page).toHaveURL(/\/login\?redirect=/)

  // The wall must render the login form itself. Asserting only the URL let a
  // bug through where `navigateTo` updated the address bar during hydration
  // while the create page stayed on screen.
  await expect(page.getByLabel('Email or username')).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Create a book recommendation.' })
  ).toHaveCount(0)
})

test('the login wall preserves the visitor locale', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(anonymousAuthResponse, 401))
  })

  await page.goto('/fr/recommendations/create')

  // French visitors stay on /fr/login (localePath), and the wall still
  // carries the localized target path back in ?redirect=.
  await expect(page).toHaveURL((url) => {
    const parsed = new URL(url)
    return (
      parsed.pathname === '/fr/login'
      && parsed.searchParams.get('redirect') === '/fr/recommendations/create'
    )
  })

  await expect(page.getByRole('button', { name: 'Connexion' })).toBeVisible()
})

test('a visitor signed in through the wall returns to the create page', async ({
  context,
  page
}) => {
  await prepareAuthPage(context, page)

  let signedIn = false

  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(
      signedIn
        ? jsonResponse(accountResponse)
        : jsonResponse(anonymousAuthResponse, 401)
    )
  })

  await page.route(apiRoute('/api/auth/login/'), async (route) => {
    expect(route.request().method()).toBe('POST')
    signedIn = true
    await route.fulfill(jsonResponse(accountResponse))
  })

  await page.goto('/recommendations/create')

  await expect(page).toHaveURL(/\/login\?redirect=/)
  await page.waitForLoadState('networkidle')

  await page.getByLabel('Email or username').fill('curatorone')
  await page.getByLabel('Password', { exact: true }).fill(validPassword)
  await page.getByRole('button', { name: 'Log in' }).click()

  // The ?redirect= target set by the auth middleware is honored after login.
  await expect(page).toHaveURL(/\/recommendations\/create$/)
  await expect(page.getByPlaceholder('The book title')).toBeVisible()
})

test('an authenticated user creates a recommendation and lands on its detail page', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(accountResponse))
  })

  await page.route(apiRoute('/api/recommendations/'), async (route) => {
    const request = route.request()

    expect(request.method()).toBe('POST')
    expect(request.headers()['x-csrftoken']).toBe(csrfToken)
    expect(request.headers()['idempotency-key']).toBeTruthy()
    expect(request.postDataJSON()).toEqual({
      title: 'The Left Hand of Darkness',
      creator_names: 'Ursula K. Le Guin',
      page_type: 'STANDALONE_WORK',
      description: '',
      external_reference_url: null,
      cover_image_url: null,
      categories: [],
      is_canonical: false
    })

    await route.fulfill(
      jsonResponse({ recommendation: { ...leftHandOfDarkness } }, 201)
    )
  })

  // Post-redirect detail page data.
  await page.route(apiRoute('/api/recommendations/42/'), async (route) => {
    await route.fulfill(jsonResponse({ recommendation: detailRecommendation }))
  })

  await page.route(apiRoute('/api/recommendations/42/supports/'), async (route) => {
    await route.fulfill(jsonResponse(supportsEnvelope))
  })

  await page.route(apiRoute('/api/recommendations/42/badges/'), async (route) => {
    await route.fulfill(jsonResponse(badgesEnvelope))
  })

  await page.goto('/recommendations/create')

  await page.getByPlaceholder('The book title').fill('The Left Hand of Darkness')
  await page.getByPlaceholder('Ursula K. Le Guin').fill('Ursula K. Le Guin')
  await page.getByRole('button', { name: 'Create recommendation' }).click()

  await expect(page).toHaveURL(/\/recommendations\/42$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'The Left Hand of Darkness' })
  ).toBeVisible()

  // Discoverer credit and read-only support surfaces render from the detail API.
  await expect(page.getByText('Curator One').first()).toBeVisible()
  await expect(page.getByText('3 supporters')).toBeVisible()
  await expect(
    page.getByText('Each support contribution is a fixed 0.01 SOL.', { exact: false })
  ).toBeVisible()
})

test('server-side canonical duplicate errors surface on the form', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(accountResponse))
  })

  await page.route(apiRoute('/api/recommendations/'), async (route) => {
    await route.fulfill(
      jsonResponse(
        { title: ['A canonical recommendation for this title already exists.'] },
        400
      )
    )
  })

  await page.goto('/recommendations/create')

  await page.getByPlaceholder('The book title').fill('The Left Hand of Darkness')
  await page.getByPlaceholder('Ursula K. Le Guin').fill('Ursula K. Le Guin')
  await page.getByRole('button', { name: 'Create recommendation' }).click()

  await expect(page.getByText('A canonical recommendation for this title already exists.')).toBeVisible()
  await expect(page).toHaveURL(/\/recommendations\/create/)
})
