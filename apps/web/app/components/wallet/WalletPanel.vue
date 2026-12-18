<script setup lang="ts">
import { formatWalletErrorMessage } from '~/utils/walletErrors'

const { t } = useI18n()
const accountStore = useAccountStore()
const {
  address,
  busy,
  canDisconnect,
  canSignMessage,
  clearError,
  connect,
  connected,
  disconnect,
  error: walletError,
  hasWallets,
  selectWallet,
  selectedWallet,
  shortenWalletAddress,
  shortAddress,
  signMessage,
  signing,
  wallets
} = useWalletConnection()
const { encodeSignature, requestChallenge, verifySignature } = useWalletLink()

const linkPending = ref(false)
const linkError = ref<string | null>(null)

const linkedAddress = computed(() => accountStore.account?.wallet_address ?? null)
const linkedShortAddress = computed(() =>
  linkedAddress.value ? shortenWalletAddress(linkedAddress.value) : null
)
const linkDisabled = computed(() =>
  !connected.value
  || !canSignMessage.value
  || !address.value
  || linkPending.value
  || busy.value
)
const walletErrorText = computed(() =>
  walletError.value ? formatWalletErrorMessage(walletError.value, t) : null
)

async function onConnect() {
  linkError.value = null
  await connect()
}

async function onDisconnect() {
  linkError.value = null
  await disconnect()
}

async function onLink() {
  if (linkDisabled.value || !address.value) {
    return
  }

  linkPending.value = true
  linkError.value = null
  clearError()

  try {
    const challenge = await requestChallenge(address.value)
    const signed = await signMessage(challenge.message)
    if (!signed) {
      // The connection composable stores the signing error; the wallet
      // error alert below shows it in the user's language.
      return
    }

    await verifySignature(address.value, encodeSignature(signed.signature))
    await accountStore.fetchAccount()
  } catch (error) {
    linkError.value = formatWalletErrorMessage(error, t)
  } finally {
    linkPending.value = false
  }
}
</script>

<template>
  <section
    class="mt-8 rounded-xl border border-rule bg-paper p-5"
    :aria-label="t('wallet.title')"
  >
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 class="text-lg font-semibold text-ink">
          {{ t('wallet.title') }}
        </h2>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-ink-muted">
          {{ t('wallet.description') }}
        </p>
      </div>
      <div
        v-if="linkedAddress"
        role="status"
        class="flex items-center gap-2 rounded-full border border-rule px-3 py-1 text-xs font-semibold text-ink"
      >
        <UIcon
          name="i-lucide-shield-check"
          class="size-4 text-beacon-600 dark:text-beacon-300"
          aria-hidden="true"
        />
        <span>{{ t('wallet.linkedStatus') }}</span>
      </div>
    </div>

    <div
      class="mt-5 flex flex-wrap items-center gap-2 text-sm"
      role="status"
    >
      <UIcon
        :name="connected ? 'i-lucide-wifi' : 'i-lucide-wifi-off'"
        class="size-4"
        aria-hidden="true"
      />
      <span class="text-ink-muted">
        {{ connected ? t('wallet.connectedStatus') : t('wallet.disconnectedStatus') }}
      </span>
    </div>

    <div
      v-if="linkedAddress"
      class="mt-4 rounded-xl border border-rule bg-vellum/70 p-4"
    >
      <p class="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
        {{ t('wallet.linkedLabel') }}
      </p>
      <p class="mt-2 text-base font-semibold text-ink">
        <span
          aria-hidden="true"
          :title="linkedAddress"
        >{{ linkedShortAddress }}</span>
        <span class="sr-only">
          {{ t('wallet.fullAddress') }}: {{ linkedAddress }}
        </span>
      </p>
    </div>

    <div
      v-else-if="connected && address"
      class="mt-4 rounded-xl border border-rule bg-vellum/70 p-4"
    >
      <p class="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
        {{ t('wallet.connectedLabel') }}
      </p>
      <p class="mt-2 text-base font-semibold text-ink">
        <span
          aria-hidden="true"
          :title="address"
        >{{ shortAddress }}</span>
        <span class="sr-only">
          {{ t('wallet.fullAddress') }}: {{ address }}
        </span>
      </p>
    </div>

    <div class="mt-5">
      <template v-if="!hasWallets">
        <UAlert
          role="status"
          color="neutral"
          variant="soft"
          icon="i-lucide-wallet"
          :title="t('wallet.noWallets')"
        />
      </template>

      <template v-else>
        <p class="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
          {{ t('wallet.walletsLabel') }}
        </p>
        <ul class="mt-3 flex flex-wrap gap-2">
          <li
            v-for="wallet in wallets"
            :key="wallet.name"
          >
            <UButton
              type="button"
              :label="wallet.name"
              color="neutral"
              :variant="selectedWallet?.name === wallet.name ? 'solid' : 'outline'"
              :aria-pressed="selectedWallet?.name === wallet.name"
              :disabled="busy || linkPending || connected"
              @click="selectWallet(wallet)"
            />
          </li>
        </ul>

        <div class="mt-4 flex flex-wrap gap-3">
          <UButton
            v-if="!connected"
            type="button"
            :label="busy ? t('wallet.connecting') : t('wallet.connect')"
            icon="i-lucide-plug"
            :disabled="!selectedWallet || busy || linkPending"
            :loading="busy && !connected"
            @click="onConnect"
          />
          <UButton
            v-else
            type="button"
            :label="busy ? t('wallet.disconnecting') : t('wallet.disconnect')"
            color="neutral"
            variant="outline"
            icon="i-lucide-unplug"
            :disabled="!canDisconnect || busy || linkPending"
            @click="onDisconnect"
          />
        </div>
      </template>
    </div>

    <div
      v-if="connected && address && !linkedAddress"
      class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center"
    >
      <UButton
        type="button"
        :label="linkPending ? t('wallet.linking') : t('wallet.link')"
        icon="i-lucide-link"
        :disabled="linkDisabled"
        :loading="linkPending || signing"
        @click="onLink"
      />
      <p
        v-if="!canSignMessage"
        class="text-sm text-ink-muted"
      >
        {{ t('wallet.errors.noSignMessage') }}
      </p>
      <p
        v-else-if="linkPending"
        class="text-sm text-ink-muted"
      >
        {{ t('wallet.signingPrompt') }}
      </p>
    </div>

    <UAlert
      v-if="walletErrorText"
      class="mt-4"
      role="alert"
      color="error"
      variant="soft"
      icon="i-lucide-circle-alert"
      :title="walletErrorText"
    />

    <UAlert
      v-if="linkError"
      class="mt-4"
      role="alert"
      color="error"
      variant="soft"
      icon="i-lucide-circle-alert"
      :title="linkError"
    />

    <UAlert
      class="mt-5"
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      :description="t('wallet.notice')"
    />
  </section>
</template>
