import { generateKeyPairSync, sign } from 'node:crypto'
import type { Page } from '@playwright/test'

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export type MockWallet = {
  address: string
  publicKey: number[]
  message: string
  signature: string
}

function base58Encode(bytes: Uint8Array) {
  let number = 0n
  for (const byte of bytes) {
    number = number * 58n + BigInt(byte)
  }
  let encoded = ''
  while (number > 0n) {
    encoded = BASE58_ALPHABET[Number(number % 58n)] + encoded
    number /= 58n
  }
  for (const byte of bytes) {
    if (byte !== 0) {
      break
    }
    encoded = `1${encoded}`
  }
  return encoded
}

export function createMockWallet(): MockWallet {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const rawPublicKey = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  const address = base58Encode(rawPublicKey)
  const message = [
    'Beacon wallet linking',
    'Account: curatorone (#1)',
    `Wallet: ${address}`,
    'Nonce: playwright-nonce',
    'Issued at: 2026-12-18T00:00:00Z',
    'Expires at: 2026-12-18T00:05:00Z'
  ].join('\n')
  const signature = sign(null, Buffer.from(message), privateKey).toString('base64')

  return {
    address,
    publicKey: Array.from(rawPublicKey),
    message,
    signature
  }
}

type MockWalletConfig = {
  address: string
  publicKey: number[]
  signature: string
  rejectSign: boolean
}

/**
 * Registers a Wallet Standard test wallet through the standard app-ready
 * event. The wallet returns a fixed signature over the mocked challenge
 * message, or rejects signing when `rejectSign` is true.
 */
export async function installMockWallet(
  page: Page,
  wallet: MockWallet,
  options: { rejectSign?: boolean } = {}
) {
  const config: MockWalletConfig = {
    address: wallet.address,
    publicKey: wallet.publicKey,
    signature: wallet.signature,
    rejectSign: Boolean(options.rejectSign)
  }

  await page.addInitScript((walletConfig: MockWalletConfig) => {
    const signatureBase64 = Uint8Array.from(
      atob(walletConfig.signature),
      char => char.charCodeAt(0)
    )
    const keyBytes = Uint8Array.from(walletConfig.publicKey)
    const account = {
      address: walletConfig.address,
      publicKey: keyBytes,
      chains: ['solana:devnet'],
      features: []
    }
    const wallet = {
      version: '1.0.0',
      name: 'Mock Wallet',
      icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
      chains: ['solana:devnet'],
      features: {
        'standard:connect': {
          version: '1.0.0',
          connect: async () => ({ accounts: [account] })
        },
        'standard:disconnect': {
          version: '1.0.0',
          disconnect: async () => {}
        },
        'solana:signMessage': {
          version: '1.0.0',
          signMessage: async (...inputs: Array<{ message: Uint8Array }>) => {
            if (walletConfig.rejectSign) {
              throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
            }
            return inputs.map(({ message }) => {
              const signedMessage = new Uint8Array(message.length + signatureBase64.length)
              signedMessage.set(message, 0)
              signedMessage.set(signatureBase64, message.length)
              return { signedMessage, signature: signatureBase64 }
            })
          }
        }
      },
      accounts: [account]
    }

    window.addEventListener('wallet-standard:app-ready', (event: Event) => {
      const api = (event as CustomEvent<{ register: (wallet: unknown) => void }>).detail
      api.register(wallet)
    })
  }, config)
}

export function shortAddress(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`
}
