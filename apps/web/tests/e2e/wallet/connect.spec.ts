import { expect, test } from '@playwright/test'

import {
  accountResponse,
  anonymousAuthResponse,
  apiRoute,
  csrfToken,
  gotoHydrated,
  jsonResponse,
  prepareRecommendationsPage
} from '../recommendations/helpers'
import { createMockWallet, installMockWallet, shortAddress } from './helpers'

test.beforeEach(async ({ context }) => {
  await prepareRecommendationsPage(context)
})

test('signed-out visitors see no wallet actions on the dashboard', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(anonymousAuthResponse, 401))
  })

  await gotoHydrated(page, '/dashboard')

  await expect(page.getByText('Log in to view your Beacon account.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Solana wallet' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Connect wallet' })).toHaveCount(0)
})

test('signed-in users without a wallet see the empty state', async ({ page }) => {
  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(accountResponse))
  })

  await gotoHydrated(page, '/dashboard')

  await expect(page.getByRole('heading', { name: 'Solana wallet' })).toBeVisible()
  await expect(
    page.getByText(
      'No Solana wallet found. Install a browser wallet extension, then reload this page.'
    )
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Connect wallet' })).toHaveCount(0)
})

test('a signed-in user connects and links a wallet', async ({ context, page }) => {
  await context.addCookies([
    {
      name: 'csrftoken',
      value: csrfToken,
      url: 'http://127.0.0.1:3000'
    }
  ])

  const wallet = createMockWallet()
  await installMockWallet(page, wallet)

  let linked = false

  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(
      jsonResponse({
        account: {
          ...accountResponse.account,
          wallet_address: linked ? wallet.address : null
        }
      })
    )
  })

  await page.route(apiRoute('/api/auth/wallet/challenge/'), async (route) => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    expect(request.headers()['x-csrftoken']).toBe(csrfToken)
    expect(request.postDataJSON()).toEqual({ wallet_address: wallet.address })

    await route.fulfill(
      jsonResponse({
        message: wallet.message,
        expires_at: '2026-12-18T00:05:00Z'
      })
    )
  })

  await page.route(apiRoute('/api/auth/wallet/verify/'), async (route) => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    expect(request.headers()['x-csrftoken']).toBe(csrfToken)
    expect(request.postDataJSON()).toEqual({
      wallet_address: wallet.address,
      signature: wallet.signature
    })

    linked = true
    await route.fulfill(
      jsonResponse({
        account: {
          ...accountResponse.account,
          wallet_address: wallet.address
        }
      })
    )
  })

  await gotoHydrated(page, '/dashboard')

  await page.getByRole('button', { name: 'Mock Wallet' }).click()
  await page.getByRole('button', { name: 'Connect wallet' }).click()

  await expect(page.getByText('Wallet connected')).toBeVisible()
  await expect(page.getByText(shortAddress(wallet.address)).first()).toBeVisible()

  await page.getByRole('button', { name: 'Link this wallet' }).click()

  await expect(page.getByText('Wallet linked')).toBeVisible()
  await expect(page.getByText('Linked wallet')).toBeVisible()
  await expect(page.getByText(shortAddress(wallet.address)).first()).toBeVisible()
  await expect(
    page.getByText(`Full wallet address: ${wallet.address}`)
  ).toBeAttached()
  await expect(page.getByRole('button', { name: 'Link this wallet' })).toHaveCount(0)
})

test('rejecting the signature request shows an error and keeps the wallet unlinked', async ({
  page
}) => {
  const wallet = createMockWallet()
  await installMockWallet(page, wallet, { rejectSign: true })

  let verifyCalled = false

  await page.route(apiRoute('/api/auth/me/'), async (route) => {
    await route.fulfill(jsonResponse(accountResponse))
  })

  await page.route(apiRoute('/api/auth/wallet/challenge/'), async (route) => {
    await route.fulfill(
      jsonResponse({
        message: wallet.message,
        expires_at: '2026-12-18T00:05:00Z'
      })
    )
  })

  await page.route(apiRoute('/api/auth/wallet/verify/'), async (route) => {
    verifyCalled = true
    await route.fulfill(jsonResponse({ detail: 'should not be called' }, 400))
  })

  await gotoHydrated(page, '/dashboard')

  await page.getByRole('button', { name: 'Mock Wallet' }).click()
  await page.getByRole('button', { name: 'Connect wallet' }).click()
  await expect(page.getByText('Wallet connected')).toBeVisible()

  await page.getByRole('button', { name: 'Link this wallet' }).click()

  await expect(page.getByRole('alert')).toContainText(
    'You rejected the request. Try again when you are ready.'
  )
  expect(verifyCalled).toBe(false)
  await expect(page.getByRole('button', { name: 'Link this wallet' })).toBeVisible()
  await expect(page.getByText('Linked wallet')).toHaveCount(0)
})
