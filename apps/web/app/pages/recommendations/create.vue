<script setup lang="ts">
definePageMeta({
  layout: 'default',
  // Login wall: the `auth` middleware redirects signed-out visitors to
  // /login?redirect=/recommendations/create before this page mounts.
  middleware: 'auth'
})

const { t } = useI18n()
const localePath = useLocalePath()
const accountStore = useAccountStore()

useHead({ title: t('recommendations.create.pageTitle') })

// Only shaped into the server-rendered pre-JS fallback (the signed-out flash);
// the client-side gate lives in the auth middleware.
const loginTarget = computed(
  () =>
    `${localePath('/login')}?redirect=${encodeURIComponent(localePath('/recommendations/create'))}`
)

// The auth middleware already resolved the session on the client, so this
// only feeds the SSR pass (which cannot see the session cookie) and covers a
// session that expired between the gate and this page. Redirects belong to
// the middleware: navigating from inside the page's own setup during
// hydration changes the URL but leaves this page rendered.
if (accountStore.status !== 'success') {
  await accountStore.fetchAccount()
}

async function onCreated(id: number) {
  await navigateTo(localePath(`/recommendations/${id}`))
}
</script>

<template>
  <div class="beacon-container py-12 sm:py-16">
    <section class="mx-auto max-w-3xl">
      <header class="border-b border-rule pb-6">
        <p class="beacon-kicker">
          {{ t('recommendations.create.eyebrow') }}
        </p>
        <h1 class="mt-3 text-4xl font-semibold tracking-[-0.055em] text-ink sm:text-5xl">
          {{ t('recommendations.create.title') }}
        </h1>
        <p class="mt-4 text-base leading-8 text-ink-muted">
          {{ t('recommendations.create.description') }}
        </p>
      </header>

      <div class="mt-6">
        <UAlert
          v-if="accountStore.status === 'pending'"
          role="status"
          color="neutral"
          variant="soft"
          :title="t('recommendations.create.loading')"
        />

        <UAlert
          v-else-if="!accountStore.isLoggedIn && accountStore.status === 'error'"
          role="alert"
          color="error"
          variant="soft"
          :title="t('recommendations.create.authRequired')"
        >
          <template #actions>
            <UButton
              :to="loginTarget"
              :label="t('recommendations.create.loginCta')"
              color="error"
              variant="soft"
            />
          </template>
        </UAlert>

        <CreateRecommendationForm
          v-else-if="accountStore.isLoggedIn"
          @created="onCreated"
        />
      </div>

      <UAlert
        class="mt-8"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('recommendations.create.activationNote')"
      />
    </section>
  </div>
</template>
