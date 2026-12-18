export type SignedWalletMessage = {
  signature: Uint8Array
  signedMessage: Uint8Array
}

export type WalletConnectionError = {
  code: string | null
  message: string
}

export function shortenWalletAddress(address: string, head = 4, tail = 4) {
  if (address.length <= head + tail + 1) {
    return address
  }
  return `${address.slice(0, head)}…${address.slice(-tail)}`
}

/**
 * Client-only wrapper around the auto-imported `@vue-solana/nuxt` wallet and
 * message-signing composables. Wallet discovery, connection, and signing run
 * only after mount or from user actions, never during SSR.
 */
export function useWalletConnection() {
  const {
    wallets,
    selectedWallet,
    refreshWallets,
    selectWallet
  } = useSolanaWallets()
  const {
    publicKey,
    connected,
    connecting,
    disconnecting,
    canConnect,
    canDisconnect,
    canSignMessage,
    connect: connectWallet,
    disconnect: disconnectWallet
  } = useSolanaWallet()
  const {
    loading: signing,
    execute: signWalletMessage
  } = useSolanaSignMessage()

  const error = ref<WalletConnectionError | null>(null)

  const address = computed(() => (publicKey.value ? String(publicKey.value) : null))
  const shortAddress = computed(() => (address.value ? shortenWalletAddress(address.value) : null))
  const hasWallets = computed(() => wallets.value.length > 0)
  const busy = computed(() => connecting.value || disconnecting.value || signing.value)

  function setError(err: unknown) {
    const code = typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : null
    error.value = {
      code,
      message: err instanceof Error ? err.message : String(err)
    }
  }

  function clearError() {
    error.value = null
  }

  async function connect() {
    if (!import.meta.client) {
      return
    }
    clearError()
    try {
      await connectWallet()
    } catch (err) {
      setError(err)
    }
  }

  async function disconnect() {
    if (!import.meta.client) {
      return
    }
    clearError()
    try {
      await disconnectWallet()
    } catch (err) {
      setError(err)
    }
  }

  async function signMessage(message: string): Promise<SignedWalletMessage | null> {
    if (!import.meta.client) {
      return null
    }
    clearError()
    try {
      const result = await signWalletMessage(new TextEncoder().encode(message))
      return {
        signature: result.signature,
        signedMessage: result.signedMessage
      }
    } catch (err) {
      setError(err)
      return null
    }
  }

  if (import.meta.client) {
    onMounted(() => {
      refreshWallets()
    })
  }

  return {
    address,
    busy,
    canConnect,
    canDisconnect,
    canSignMessage,
    clearError,
    connect,
    connected,
    disconnect,
    error,
    hasWallets,
    selectWallet,
    selectedWallet,
    shortenWalletAddress,
    shortAddress,
    signMessage,
    signing,
    wallets
  }
}
