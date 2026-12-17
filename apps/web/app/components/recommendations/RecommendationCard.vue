<script setup lang="ts">
import type { RecommendationSummary } from '~/types/recommendations'

const props = defineProps<{
  recommendation: RecommendationSummary
}>()

const { t, locale } = useI18n()
const localePath = useLocalePath()

const isActive = computed(() => props.recommendation.status === 'ACTIVE')

const statusLabel = computed(() =>
  isActive.value
    ? t('recommendations.status.active')
    : t('recommendations.status.inactive')
)

const statusIcon = computed(() =>
  isActive.value ? 'i-lucide-radio' : 'i-lucide-pause'
)

const supportersLabel = computed(() =>
  t('recommendations.card.supporters', { count: props.recommendation.support_count })
)

const createdAtLabel = computed(() =>
  new Date(props.recommendation.created_at).toLocaleDateString(locale.value, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
)

const to = computed(() => localePath(`/recommendations/${props.recommendation.id}`))
</script>

<template>
  <NuxtLink
    :to="to"
    class="group block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-beacon-600 dark:focus-visible:outline-beacon-300"
  >
    <article class="beacon-panel flex h-full flex-col gap-4 p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-ledger">
      <div
        v-if="recommendation.cover_image_url"
        class="overflow-hidden rounded-xl border border-rule bg-vellum"
      >
        <img
          :src="recommendation.cover_image_url"
          :alt="t('recommendations.card.coverAlt', { title: recommendation.title })"
          class="aspect-[3/4] w-full object-cover"
          loading="lazy"
        >
      </div>

      <div
        v-else
        class="flex aspect-[3/4] items-center justify-center rounded-xl border border-rule bg-vellum"
        aria-hidden="true"
      >
        <UIcon
          name="i-lucide-book-open"
          class="size-10 text-ink-faint"
        />
      </div>

      <div class="flex flex-col gap-2">
        <p class="beacon-kicker">
          {{ t('recommendations.card.eyebrow') }}
        </p>
        <h3 class="font-serif text-2xl font-semibold leading-tight tracking-[-0.03em] text-ink">
          {{ recommendation.title }}
        </h3>
        <p class="text-sm font-medium text-ink-muted">
          {{ t('recommendations.card.byline', { creators: recommendation.creator_names }) }}
        </p>
      </div>

      <ul
        v-if="recommendation.categories.length"
        class="flex flex-wrap gap-2"
      >
        <li
          v-for="category in recommendation.categories"
          :key="category.id"
        >
          <UBadge
            :label="category.name"
            color="neutral"
            variant="subtle"
            size="sm"
          />
        </li>
      </ul>

      <div class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
        <UBadge
          :label="statusLabel"
          :color="isActive ? 'success' : 'neutral'"
          variant="subtle"
          size="sm"
          :icon="statusIcon"
        />
        <p class="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
          <UIcon
            name="i-lucide-users"
            class="size-4 text-ink-faint"
            aria-hidden="true"
          />
          <span>{{ supportersLabel }}</span>
        </p>
      </div>

      <p class="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">
        {{ t('recommendations.card.created', { date: createdAtLabel }) }}
      </p>
    </article>
  </NuxtLink>
</template>
