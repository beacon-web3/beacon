<script setup lang="ts">
import type { RecommendationDetail } from '~/types/recommendations'

definePageMeta({
  layout: 'default'
})

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const accountStore = useAccountStore()
const {
  getRecommendation,
  listSupports,
  listBadges,
  bookmark,
  removeBookmark,
  isBookmarked
} = useRecommendationsApi()

const idParam = computed(() => String(route.params.id ?? ''))

const {
  data: recommendationData,
  status: recommendationStatus,
  error: recommendationError,
  refresh: refreshRecommendation
} = await useAsyncData(
  'recommendation-detail',
  () => getRecommendation(idParam.value),
  { watch: [idParam] }
)

const { data: supportsData } = await useAsyncData('recommendation-supports', () =>
  listSupports(idParam.value, { page_size: 10 })
)

const { data: badgesData } = await useAsyncData('recommendation-badges', () =>
  listBadges(idParam.value, { page_size: 20 })
)

const view = computed(() => recommendationData.value ?? null)

const detail = computed(() => {
  const current = view.value
  return current && 'creator' in current ? (current as RecommendationDetail) : null
})

const isLoading = computed(() => recommendationStatus.value === 'pending')

const notFound = computed(() => {
  // useAsyncData wraps handler errors with createError(), which preserves
  // `statusCode`/`data` but not the ApiFetchError class identity.
  const error = recommendationError.value as { statusCode?: number } | null
  return error?.statusCode === 404
})

const supports = computed(() => supportsData.value?.results ?? [])
const badges = computed(() => badgesData.value?.results ?? [])

const isActive = computed(() => view.value?.status === 'ACTIVE')

const statusLabel = computed(() =>
  isActive.value
    ? t('recommendations.status.active')
    : t('recommendations.status.inactive')
)

const pageTitle = computed(() =>
  view.value ? `${view.value.title} · Beacon` : t('recommendations.detail.loadingTitle')
)

useHead({ title: pageTitle })

const bookmarkState = ref(false)
const bookmarkPending = ref(false)
const bookmarkError = ref(false)

async function syncBookmarkState() {
  if (!accountStore.isLoggedIn || !view.value) {
    bookmarkState.value = false
    return
  }
  bookmarkState.value = await isBookmarked(idParam.value)
}

onMounted(async () => {
  if (accountStore.status === 'idle') {
    await accountStore.fetchAccount()
  }
  if (accountStore.isLoggedIn) {
    // Anonymous SSR fetch returns the summary shape; authed clients get the
    // full detail payload (creator, recommender, description, ...).
    if (!detail.value) {
      await refreshRecommendation()
    }
    await syncBookmarkState()
  }
})

watch(
  () => accountStore.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) {
      refreshRecommendation()
      syncBookmarkState()
    } else {
      bookmarkState.value = false
    }
  }
)

async function toggleBookmark() {
  if (bookmarkPending.value) {
    return
  }
  bookmarkPending.value = true
  bookmarkError.value = false

  try {
    if (bookmarkState.value) {
      await removeBookmark(idParam.value)
      bookmarkState.value = false
    } else {
      await bookmark(idParam.value)
      bookmarkState.value = true
    }
  } catch {
    bookmarkError.value = true
  } finally {
    bookmarkPending.value = false
  }
}

const loginTarget = computed(
  () => `${localePath('/login')}?redirect=${encodeURIComponent(localePath(`/recommendations/${idParam.value}`))}`
)

const createdAtLabel = computed(() =>
  view.value
    ? new Date(view.value.created_at).toLocaleDateString(locale.value, {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : ''
)

const pageTypeLabel = computed(() =>
  view.value?.page_type === 'RECOGNIZED_SERIES'
    ? t('recommendations.pageType.series')
    : t('recommendations.pageType.standalone')
)

const reviewStatusLabel = computed(() => {
  const status = detail.value?.review_status
  return status ? t(`recommendations.detail.reviewStatuses.${status}`) : ''
})

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(locale.value, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
</script>

<template>
  <div class="beacon-container py-12 sm:py-16">
    <NuxtLink
      :to="localePath('/recommendations')"
      class="inline-flex items-center gap-2 text-sm font-semibold text-ink-muted transition hover:text-ink"
    >
      <UIcon
        name="i-lucide-arrow-left"
        class="size-4"
        aria-hidden="true"
      />
      {{ t('recommendations.detail.back') }}
    </NuxtLink>

    <div
      v-if="isLoading"
      class="mt-6 animate-pulse"
      aria-busy="true"
      :aria-label="t('recommendations.detail.loadingTitle')"
    >
      <div class="h-8 w-2/3 rounded bg-vellum" />
      <div class="mt-4 h-4 w-1/3 rounded bg-vellum" />
      <div class="mt-8 h-64 rounded-2xl bg-vellum" />
    </div>

    <UAlert
      v-else-if="notFound"
      class="mt-6"
      role="alert"
      color="error"
      variant="soft"
      :title="t('recommendations.detail.notFoundTitle')"
      :description="t('recommendations.detail.notFoundDescription')"
    >
      <template #actions>
        <UButton
          :to="localePath('/recommendations')"
          :label="t('recommendations.detail.backToList')"
          color="error"
          variant="soft"
        />
      </template>
    </UAlert>

    <UAlert
      v-else-if="recommendationError || !view"
      class="mt-6"
      role="alert"
      color="error"
      variant="soft"
      :title="t('recommendations.detail.errorTitle')"
      :description="t('recommendations.detail.errorDescription')"
    >
      <template #actions>
        <UButton
          :label="t('recommendations.list.retry')"
          color="error"
          variant="soft"
          icon="i-lucide-refresh-cw"
          @click="refreshRecommendation()"
        />
      </template>
    </UAlert>

    <div
      v-else
      class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]"
    >
      <div class="flex flex-col gap-6">
        <section class="beacon-panel overflow-hidden">
          <div class="grid gap-0 sm:grid-cols-[13rem_minmax(0,1fr)]">
            <div class="border-b border-rule bg-vellum p-5 sm:border-b-0 sm:border-e">
              <div
                v-if="view.cover_image_url"
                class="overflow-hidden rounded-lg border border-rule bg-paper shadow-ledger"
              >
                <img
                  :src="view.cover_image_url"
                  :alt="t('recommendations.card.coverAlt', { title: view.title })"
                  class="aspect-[3/4] w-full object-cover"
                >
              </div>
              <div
                v-else
                class="flex aspect-[3/4] items-center justify-center rounded-lg border border-rule bg-paper p-4 shadow-ledger"
                aria-hidden="true"
              >
                <UIcon
                  name="i-lucide-book-open"
                  class="size-10 text-ink-faint"
                />
              </div>
            </div>

            <div class="p-6 sm:p-7">
              <div class="flex flex-wrap items-center gap-2">
                <UBadge
                  :label="pageTypeLabel"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                />
                <UBadge
                  :label="statusLabel"
                  :color="isActive ? 'success' : 'neutral'"
                  variant="subtle"
                  size="sm"
                  :icon="isActive ? 'i-lucide-radio' : 'i-lucide-pause'"
                />
                <UBadge
                  v-if="detail?.is_canonical"
                  :label="t('recommendations.detail.canonical')"
                  color="primary"
                  variant="subtle"
                  size="sm"
                  icon="i-lucide-badge-check"
                />
              </div>

              <h1 class="mt-4 font-serif text-4xl font-semibold leading-[1.05] tracking-[-0.04em] text-ink sm:text-5xl">
                {{ view.title }}
              </h1>

              <p class="mt-3 text-base font-medium text-ink-muted">
                {{ t('recommendations.card.byline', { creators: view.creator_names }) }}
              </p>

              <p class="mt-2 text-sm text-ink-faint">
                {{ t('recommendations.card.created', { date: createdAtLabel }) }}
              </p>

              <p
                v-if="detail?.description"
                class="mt-5 whitespace-pre-line text-base leading-8 text-ink"
              >
                {{ detail.description }}
              </p>

              <div
                v-if="detail?.external_reference_url"
                class="mt-5"
              >
                <UButton
                  :to="detail.external_reference_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  :label="t('recommendations.detail.externalLink')"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-external-link"
                />
              </div>

              <ul
                v-if="view.categories.length"
                class="mt-5 flex flex-wrap gap-2"
              >
                <li
                  v-for="category in view.categories"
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
            </div>
          </div>
        </section>

        <section
          v-if="detail"
          class="beacon-panel p-5 sm:p-6"
          :aria-label="t('recommendations.detail.creditHeading')"
        >
          <p class="beacon-kicker">
            {{ t('recommendations.detail.creditHeading') }}
          </p>

          <dl class="mt-4 grid gap-4 sm:grid-cols-2">
            <div class="rounded-xl border border-rule bg-paper p-4">
              <dt class="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {{ t('recommendations.detail.discoverer') }}
              </dt>
              <dd class="mt-2 text-base font-semibold text-ink">
                {{ detail.creator?.display_name || detail.creator?.username || t('recommendations.detail.unknownAccount') }}
              </dd>
            </div>

            <div class="rounded-xl border border-rule bg-paper p-4">
              <dt class="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {{ t('recommendations.detail.currentRecommender') }}
              </dt>
              <dd class="mt-2 text-base font-semibold text-ink">
                {{ detail.current_recommender?.display_name || detail.current_recommender?.username || t('recommendations.detail.noCurrentRecommender') }}
              </dd>
            </div>

            <div class="rounded-xl border border-rule bg-paper p-4">
              <dt class="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {{ t('recommendations.detail.cycle') }}
              </dt>
              <dd class="mt-2 text-base font-semibold text-ink">
                {{ detail.recommendation_cycle_number }}
              </dd>
            </div>

            <div class="rounded-xl border border-rule bg-paper p-4">
              <dt class="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {{ t('recommendations.detail.reviewStatus') }}
              </dt>
              <dd class="mt-2 text-base font-semibold text-ink">
                {{ reviewStatusLabel }}
              </dd>
            </div>
          </dl>
        </section>

        <SupportPreview
          :support-count="view.support_count"
          :supports="supports"
        />
      </div>

      <aside class="flex flex-col gap-6">
        <section
          class="beacon-panel p-5 sm:p-6"
          :aria-label="t('recommendations.detail.bookmarkHeading')"
        >
          <p class="beacon-kicker">
            {{ t('recommendations.detail.bookmarkHeading') }}
          </p>

          <div
            v-if="accountStore.status === 'pending'"
            class="mt-4 h-10 animate-pulse rounded-lg bg-vellum"
            aria-hidden="true"
          />

          <template v-else-if="accountStore.isLoggedIn">
            <UButton
              class="mt-4 w-full"
              :label="bookmarkState ? t('recommendations.detail.bookmarkRemove') : t('recommendations.detail.bookmarkAdd')"
              :icon="bookmarkState ? 'i-lucide-bookmark-check' : 'i-lucide-bookmark'"
              color="neutral"
              variant="outline"
              :loading="bookmarkPending"
              :disabled="bookmarkPending"
              @click="toggleBookmark"
            />
            <UAlert
              v-if="bookmarkError"
              class="mt-3"
              role="alert"
              color="error"
              variant="soft"
              :description="t('recommendations.detail.bookmarkError')"
            />
          </template>

          <template v-else>
            <p class="mt-3 text-sm leading-6 text-ink-muted">
              {{ t('recommendations.detail.bookmarkLoginPrompt') }}
            </p>
            <UButton
              class="mt-4 w-full"
              :to="loginTarget"
              :label="t('recommendations.detail.bookmarkLoginCta')"
              trailing-icon="i-lucide-arrow-right"
            />
          </template>
        </section>

        <section
          class="beacon-panel p-5 sm:p-6"
          :aria-label="t('recommendations.detail.badgesHeading')"
        >
          <p class="beacon-kicker">
            {{ t('recommendations.detail.badgesHeading') }}
          </p>

          <p
            v-if="!badges.length"
            class="mt-3 text-sm text-ink-muted"
          >
            {{ t('recommendations.detail.noBadges') }}
          </p>

          <ul
            v-else
            class="mt-4 space-y-3"
          >
            <li
              v-for="entry in badges"
              :key="entry.id"
              class="flex items-center justify-between gap-3 rounded-xl border border-rule bg-paper px-4 py-3"
            >
              <span class="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <UBadge
                  :label="entry.tier"
                  color="primary"
                  variant="subtle"
                  size="sm"
                />
                {{ entry.account.display_name || entry.account.username }}
              </span>
              <span class="text-xs font-medium text-ink-muted">
                {{ formatDate(entry.earned_at) }}
              </span>
            </li>
          </ul>

          <UAlert
            class="mt-4"
            color="neutral"
            variant="subtle"
            icon="i-lucide-shield-check"
            :description="t('recommendations.detail.badgeNote')"
          />
        </section>
      </aside>
    </div>
  </div>
</template>
