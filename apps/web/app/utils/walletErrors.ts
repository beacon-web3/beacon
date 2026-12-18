import { ApiFetchError } from '~/composables/useApiFetch'

type TranslateFn = (key: string) => string

const SERVER_ERROR_KEYS: Record<string, string> = {
  'This wallet address cannot be linked.': 'wallet.errors.unavailable',
  'This account already has a linked wallet.': 'wallet.errors.alreadyLinked',
  'No wallet challenge is pending. Request a new challenge.': 'wallet.errors.challengeMissing',
  'The wallet challenge has expired. Request a new challenge.': 'wallet.errors.expired',
  'The wallet address does not match the challenge.': 'wallet.errors.mismatch',
  'The wallet signature is invalid.': 'wallet.errors.invalidSignature',
  'Enter a valid Solana wallet address.': 'wallet.errors.invalidAddress',
  'Enter a valid signature.': 'wallet.errors.invalidSignature'
}

function firstString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const message = firstString(item)
      if (message) {
        return message
      }
    }
  }
  return undefined
}

export function formatWalletErrorMessage(error: unknown, t: TranslateFn) {
  if (error instanceof ApiFetchError) {
    const data = error.data
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const payload = data as Record<string, unknown>
      const message
        = firstString(payload.non_field_errors)
          ?? firstString(payload.wallet_address)
          ?? firstString(payload.signature)
          ?? firstString(payload.detail)
          ?? firstString(payload)
      if (message && SERVER_ERROR_KEYS[message]) {
        return t(SERVER_ERROR_KEYS[message])
      }
    }
    if (!error.statusCode) {
      return t('wallet.errors.network')
    }
    if (error.statusCode === 429) {
      return t('wallet.errors.tooManyRequests')
    }
    return t('wallet.errors.linkFailed')
  }

  if (typeof error === 'object' && error !== null && 'code' in error) {
    if (error.code === 'USER_REJECTED') {
      return t('wallet.errors.rejected')
    }
    if (error.code === 'NO_WALLET_SELECTED') {
      return t('wallet.errors.noWalletSelected')
    }
  }

  return t('wallet.errors.fallback')
}
