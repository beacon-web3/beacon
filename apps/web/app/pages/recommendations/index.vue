<script setup lang="ts">
import type { RecommendationListParams } from '~/types/recommendations'

definePageMeta({
  layout: 'default'
})

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const accountStore = useAccountStore()
const { listRecommendations, listCategories } = useRecommendationsApi()

const searchInput = ref(typeof route.query.search === 'string' ? route.query.search : '')
const searchHint = ref(false)

let searchTimer: ReturnType<typeof setTimeout> | undefined

const queryValue = (key: string) =>
  typeof route.query[key] === 'string' ? (route.query[key] as string) : ''

const category = computed(() => queryValue('category'))
const ordering = computed(() => queryValue('ordering'))

const listParams = computed<RecommendationListParams>(() => {
  const params: RecommendationListParams = {}
  const searchQuery = queryValue('search')
  const categoryQuery = queryValue('category')
  const orderingQuery = queryValue('ordering')
  const pageQuery = Number.parseInt(queryValue('page'), 10) || 1

  if (searchQuery.length >= 3) {
    params.search = searchQuery
  }
  if (categoryQuery) {
    params.category = categoryQuery
  }
  if (orderingQuery) {
    params.ordering = orderingQuery
  }
  if (pageQuery > 1) {
    params.page = pageQuery
  }

  return params
})

const { data, status, error, refresh } = await useAsyncData(
  'recommendations-list',
  () => listRecommendations(listParams.value),
  { watch: [() => route.query] }
)

const { data: categoriesData } = await useAsyncData('recommendation-categories', () =>
  listCategories('BOOK')
)

const categories = computed(() => categoriesData.value ?? [])

const recommendations = computed(() => data.value?.results ?? [])
const count = computed(() => data.value?.count ?? 0)
const pageSize = computed(() => data.value?.page_size ?? 20)
const currentPage = computed(() => data.value?.page ?? 1)
const totalPages = computed(() => Math.max(1, Math.ceil(count.value / pageSize.value)))

const isLoading = computed(() => status.value === 'pending')
const isEmpty = computed(() => !isLoading.value && recommendations.value.length === 0)

const orderingOptions = computed(() => [
  { value: '-created_at', label: t('recommendations.list.orderingNewest') },
  { value: 'created_at', label: t('recommendations.list.orderingOldest') },
  { value: '-support_count', label: t('recommendations.list.orderingMostSupported') }
])

// Reka UI's Select rejects items with an empty-string value, so "all" is a
// sentinel that maps back to no category filter.
const ALL_CATEGORIES = 'all'

const categoryOptions = computed(() => [
  { value: ALL_CATEGORIES, label: t('recommendations.list.categoryAll') },
  ...categories.value.map(entry => ({ value: entry.slug, label: entry.name }))
])

const rangeLabel = computed(() =>
  t('recommendations.list.range', {
    first: (currentPage.value - 1) * pageSize.value + (recommendations.value.length ? 1 : 0),
    last: (currentPage.value - 1) * pageSize.value + recommendations.value.length,
    count: count.value
  })
)

function updateQuery(patch: Record<string, string | undefined>) {
  const currentQuery = Object.fromEntries(
    Object.entries({ ...route.query }).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  )

  const nextQuery = Object.fromEntries(
    Object.entries({ ...currentQuery, ...patch })
      .filter(([, value]) => value !== undefined && value !== '')
  )

  return router.replace({ query: nextQuery })
}

function onSearchInput() {
  searchHint.value = false
  if (searchTimer) {
    clearTimeout(searchTimer)
  }

  searchTimer = setTimeout(() => {
    const value = searchInput.value.trim()

    if (value.length === 0) {
      updateQuery({ search: undefined, page: undefined })
      return
    }

    if (value.length < 3) {
      searchHint.value = true
      updateQuery({ search: undefined, page: undefined })
      return
    }

    updateQuery({ search: value, page: undefined })
  }, 400)
}

function onCategoryChange(value: string | undefined) {
  updateQuery({ category: value && value !== ALL_CATEGORIES ? value : undefined, page: undefined })
}

function onOrderingChange(value: string | undefined) {
  updateQuery({ ordering: value || undefined, page: undefined })
}

function goToPage(pageNumber: number) {
  updateQuery({ page: pageNumber > 1 ? String(pageNumber) : undefined })
}

function retry() {
  refresh()
}
</script>

<template>
  <div class="beacon-container py-12 sm:py-16">
    <section class="flex flex-col gap-6 border-b border-rule pb-8 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p class="beacon-kicker">
          {{ t('recommendations.list.eyebrow') }}
        </p>
        <h1 class="mt-3 text-4xl font-semibold tracking-[-0.055em] text-ink sm:text-5xl">
          {{ t('recommendations.list.title') }}
        </h1>
        <p class="mt-4 max-w-2xl text-base leading-8 text-ink-muted">
          {{ t('recommendations.list.description') }}
        </p>
      </div>

      <UButton
        v-if="accountStore.isLoggedIn"
        :to="localePath('/recommendations/create')"
        :label="t('recommendations.list.createCta')"
        trailing-icon="i-lucide-plus"
      />
    </section>

    <section
      class="mt-8 flex flex-col gap-4 sm:flex-row sm:items-end"
      :aria-label="t('recommendations.list.filtersLabel')"
    >
      <div class="flex-1">
        <UFormField
          :label="t('recommendations.list.searchLabel')"
          name="search"
        >
          <UInput
            id="recommendation-search"
            v-model="searchInput"
            name="search"
            type="search"
            size="xl"
            icon="i-lucide-search"
            :placeholder="t('recommendations.list.searchPlaceholder')"
            class="w-full"
            autocomplete="off"
            @input="onSearchInput"
          />
        </UFormField>
        <p
          v-if="searchHint"
          class="mt-1.5 text-xs font-medium text-ink-muted"
          role="status"
        >
          {{ t('recommendations.list.searchHint') }}
        </p>
      </div>

      <UFormField
        :label="t('recommendations.list.categoryLabel')"
        name="category"
        class="sm:w-56"
      >
        <USelect
          :model-value="category || ALL_CATEGORIES"
          :items="categoryOptions"
          value-key="value"
          size="xl"
          class="w-full"
          :placeholder="t('recommendations.list.categoryAll')"
          @update:model-value="onCategoryChange"
        />
      </UFormField>

      <UFormField
        :label="t('recommendations.list.orderingLabel')"
        name="ordering"
        class="sm:w-56"
      >
        <USelect
          :model-value="ordering || '-created_at'"
          :items="orderingOptions"
          value-key="value"
          size="xl"
          class="w-full"
          @update:model-value="onOrderingChange"
        />
      </UFormField>
    </section>

    <p
      v-if="data && !isEmpty"
      class="mt-6 text-sm font-medium text-ink-muted"
      role="status"
    >
      {{ rangeLabel }}
    </p>

    <section
      v-if="isLoading"
      class="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
      :aria-label="t('recommendations.list.loading')"
      aria-busy="true"
    >
      <div
        v-for="n in 6"
        :key="n"
        class="beacon-panel animate-pulse p-5"
      >
        <div class="aspect-[3/4] rounded-xl bg-vellum" />
        <div class="mt-4 h-6 w-3/4 rounded bg-vellum" />
        <div class="mt-3 h-4 w-1/2 rounded bg-vellum" />
        <div class="mt-4 h-8 rounded bg-vellum" />
      </div>
    </section>

    <UAlert
      v-else-if="error"
      class="mt-6"
      role="alert"
      color="error"
      variant="soft"
      :title="t('recommendations.list.errorTitle')"
      :description="t('recommendations.list.errorDescription')"
    >
      <template #actions>
        <UButton
          :label="t('recommendations.list.retry')"
          color="error"
          variant="soft"
          icon="i-lucide-refresh-cw"
          @click="retry"
        />
      </template>
    </UAlert>

    <UAlert
      v-else-if="isEmpty"
      class="mt-6"
      role="status"
      color="neutral"
      variant="soft"
      :title="t('recommendations.list.emptyTitle')"
      :description="t('recommendations.list.emptyDescription')"
    />

    <section
      v-else
      class="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
      :aria-label="t('recommendations.list.resultsLabel')"
    >
      <RecommendationCard
        v-for="recommendation in recommendations"
        :key="recommendation.id"
        :recommendation="recommendation"
      />
    </section>

    <nav
      v-if="!isLoading && !error && totalPages > 1"
      class="mt-10 flex items-center justify-between gap-4 border-t border-rule pt-6"
      :aria-label="t('recommendations.list.paginationLabel')"
    >
      <UButton
        :label="t('recommendations.list.previous')"
        color="neutral"
        variant="outline"
        icon="i-lucide-arrow-left"
        :disabled="currentPage <= 1"
        @click="goToPage(currentPage - 1)"
      />

      <p class="text-sm font-semibold text-ink">
        {{ t('recommendations.list.pageOf', { page: currentPage, total: totalPages }) }}
      </p>

      <UButton
        :label="t('recommendations.list.next')"
        color="neutral"
        variant="outline"
        trailing-icon="i-lucide-arrow-right"
        :disabled="currentPage >= totalPages"
        @click="goToPage(currentPage + 1)"
      />
    </nav>
  </div>
</template>
