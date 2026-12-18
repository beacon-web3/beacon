export type WalletChallenge = {
  message: string
  expires_at: string
}

export type WalletVerifyResponse = {
  account: {
    id: number
    wallet_address: string | null
  }
}

export function useWalletLink() {
  const { apiFetch } = useApiFetch()

  function requestChallenge(walletAddress: string) {
    return apiFetch<WalletChallenge>('/api/auth/wallet/challenge/', {
      method: 'POST',
      body: { wallet_address: walletAddress }
    })
  }

  function verifySignature(walletAddress: string, signature: string) {
    return apiFetch<WalletVerifyResponse>('/api/auth/wallet/verify/', {
      method: 'POST',
      body: { wallet_address: walletAddress, signature }
    })
  }

  function encodeSignature(signature: Uint8Array) {
    let binary = ''
    for (const byte of signature) {
      binary += String.fromCharCode(byte)
    }
    return btoa(binary)
  }

  return { encodeSignature, requestChallenge, verifySignature }
}
