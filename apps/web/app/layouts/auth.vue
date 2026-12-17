<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()

const homeSectionPath = (hash: string) => `${localePath('/')}${hash}`

const navLinks = computed(() => [
  { label: t('nav.problem'), to: homeSectionPath('#signal') },
  { label: t('nav.howItWorks'), to: homeSectionPath('#how-it-works') },
  { label: t('nav.supportPreview'), to: homeSectionPath('#ledger') }
])
</script>

<template>
  <UHeader
    class="border-b border-rule/80 bg-paper/86 backdrop-blur-xl"
    :menu="{ title: t('nav.menu'), description: '' }"
    :ui="{
      container: 'beacon-container h-16',
      left: 'min-w-0',
      // Same breakpoint as the default layout: the inline nav starts at lg
      // so it can't overflow the md–lg range, and the panel toggle
      // (`lg:hidden`) covers the links below it.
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
    </template>

    <template #right>
      <LanguageSwitcher />

      <UColorModeButton
        color="neutral"
        variant="ghost"
      />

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
  </UHeader>

  <UMain>
    <slot />
  </UMain>

  <USeparator
    icon="i-lucide-book-open"
    class="text-ink-faint"
  />

  <UFooter
    :ui="{ container: 'pb-8' }"
  >
    <template #default>
      <p class="max-w-xl text-sm leading-6 text-ink-muted">
        {{ t('footer.description') }}
      </p>
    </template>
  </UFooter>
</template>
