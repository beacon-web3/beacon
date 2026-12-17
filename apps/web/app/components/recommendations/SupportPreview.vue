<script setup lang="ts">
import type { SupportEntry } from '~/types/recommendations'

const props = defineProps<{
  supportCount: number
  supports: SupportEntry[]
}>()

const { t, locale } = useI18n()

const amountLabel = computed(() => t('recommendations.support.costValue'))

const supporterLabel = (entry: SupportEntry) =>
  t('recommendations.support.entry', { number: entry.supporter_number })

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(locale.value, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
</script>

<template>
  <section
    class="beacon-panel p-5 sm:p-6"
    :aria-label="t('recommendations.support.heading')"
  >
    <p class="beacon-kicker">
      {{ t('recommendations.support.eyebrow') }}
    </p>

    <div class="mt-3 flex flex-wrap items-baseline justify-between gap-3">
      <p class="text-4xl font-semibold tracking-[-0.04em] text-ink">
        {{ t('recommendations.support.count', { count: props.supportCount }) }}
      </p>
      <p class="inline-flex items-center gap-2 rounded-full border border-rule bg-vellum px-3 py-1 text-sm font-semibold text-ink">
        <UIcon
          name="i-lucide-coins"
          class="size-4 text-ink-faint"
          aria-hidden="true"
        />
        {{ amountLabel }}
      </p>
    </div>

    <UAlert
      class="mt-4"
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      :description="t('recommendations.support.readOnlyNote')"
    />

    <p
      v-if="!supports.length"
      class="mt-5 text-sm text-ink-muted"
    >
      {{ t('recommendations.support.empty') }}
    </p>

    <ul
      v-else
      class="mt-5 divide-y divide-rule rounded-xl border border-rule bg-paper"
    >
      <li
        v-for="entry in supports"
        :key="entry.id"
        class="flex items-center justify-between gap-3 px-4 py-3"
      >
        <span class="inline-flex items-center gap-2 text-sm font-semibold text-ink">
          <UIcon
            name="i-lucide-user-round"
            class="size-4 text-ink-faint"
            aria-hidden="true"
          />
          {{ supporterLabel(entry) }}
        </span>
        <span class="text-xs font-medium text-ink-muted">
          {{ formatDate(entry.created_at) }}
        </span>
      </li>
    </ul>
  </section>
</template>
