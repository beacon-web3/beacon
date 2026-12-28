<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()
const accountStore = useAccountStore()
const route = useRoute()

// A page with a full-bleed hero (the homepage scene) hides the header until
// the visitor scrolls past the hero; it then slides in from the top and stays.
const headerRevealed = useState('beacon-hero-header-revealed', () => false)
const headerHidden = computed(() => route.meta.heroOverlay === true && !headerRevealed.value)

const homeSectionPath = (hash: string) => `${localePath('/')}${hash}`

const navLinks = computed(() => [
  { label: t('nav.discover'), to: localePath('/recommendations') },
  { label: t('nav.problem'), to: homeSectionPath('#signal') },
  { label: t('nav.howItWorks'), to: homeSectionPath('#how-it-works') },
  { label: t('nav.supportPreview'), to: homeSectionPath('#ledger') },
  ...(accountStore.isLoggedIn
    ? [{ label: t('nav.create'), to: localePath('/recommendations/create') }]
    : [])
])

async function handleLogout() {
  await accountStore.logout()
}

onMounted(() => {
  if (accountStore.status !== 'success') {
    accountStore.fetchAccount()
  }
})
</script>

<template>
  <UHeader
    class="border-b border-rule/80 bg-paper/86 backdrop-blur-xl transition-[translate,visibility] duration-500 ease-out motion-reduce:transition-none"
    :class="{ '-translate-y-full invisible': headerHidden }"
    :menu="{ title: t('nav.menu'), description: '' }"
    :ui="{
      container: 'beacon-container h-16',
      left: 'min-w-0',
      // The desktop nav appears at lg, matching the menu toggle's
      // `lg:hidden`: between md and lg the full row (logo, five links,
      // language/theme/login/CTA) is wider than the viewport and overflowed
      // the header, especially after the Ledger link became Support
      // preview. Below lg the panel's own nav covers those links.
      center: 'hidden lg:flex',
      right: 'gap-2'
    }"
  >
    <template #left>
      <NuxtLink
        :to="localePath('/')"
        :aria-label="t('nav.home')"
      >
        <AppLogo class="shrink-0" />
      </NuxtLink>
    </template>

    <UNavigationMenu
      :items="navLinks"
      variant="link"
      color="neutral"
      class="justify-center"
    />

    <template #body>
      <!-- Mobile menu panel: the desktop bar (center slot) is hidden on
           small viewports, so the panel needs its own nav links. -->
      <UNavigationMenu
        orientation="vertical"
        :items="navLinks"
        variant="link"
        color="neutral"
      />

      <!-- The panel can open below the lg breakpoint (the toggle is
           `lg:hidden`), so the account actions live here instead of the
           reused right slot, which would overflow the panel header. -->
      <UButton
        v-if="accountStore.isLoggedIn"
        class="mt-4 lg:hidden"
        :to="localePath('/dashboard')"
        :label="t('nav.dashboard')"
        color="neutral"
        variant="soft"
        block
      />

      <UButton
        v-if="accountStore.isLoggedIn"
        class="mt-2 lg:hidden"
        :label="t('nav.logout')"
        color="neutral"
        variant="outline"
        block
        @click="handleLogout"
      />
    </template>

    <template #right>
      <LanguageSwitcher />

      <UColorModeButton
        color="neutral"
        variant="ghost"
      />

      <template v-if="accountStore.isLoggedIn">
        <UButton
          class="hidden lg:inline-flex"
          :to="localePath('/recommendations/create')"
          :label="t('nav.create')"
          color="neutral"
          variant="ghost"
          icon="i-lucide-plus"
        />

        <UButton
          class="hidden lg:inline-flex"
          :to="localePath('/dashboard')"
          :label="t('nav.dashboard')"
          color="neutral"
          variant="ghost"
        />

        <span class="hidden lg:inline text-sm font-medium text-ink-muted max-w-[10rem] truncate">
          {{ accountStore.account?.username }}
        </span>

        <UButton
          class="hidden lg:inline-flex"
          :label="t('nav.logout')"
          color="neutral"
          variant="ghost"
          @click="handleLogout"
        />
      </template>

      <template v-else>
        <UButton
          :to="localePath('/login')"
          :label="t('nav.login')"
          color="neutral"
          variant="ghost"
        />

        <UButton
          :to="localePath('/signup')"
          :label="t('nav.signup')"
          color="primary"
          trailing-icon="i-lucide-arrow-right"
          class="hidden sm:inline-flex"
        />
      </template>
    </template>
  </UHeader>

  <UMain class="min-h-[calc(100vh-9rem)]">
    <slot />
  </UMain>

  <USeparator
    icon="i-lucide-book-open"
    class="text-ink-faint"
  />

  <UFooter
    class="bg-paper/70"
    :ui="{ container: 'beacon-container py-8' }"
  >
    <template #left>
      <p class="max-w-xl text-sm leading-6 text-ink-muted">
        {{ t('footer.description') }}
      </p>
    </template>

    <template #right>
      <UButton
        :to="localePath('/signup')"
        :label="t('nav.joinWaitlist')"
        color="neutral"
        variant="outline"
      />
    </template>
  </UFooter>
</template>
