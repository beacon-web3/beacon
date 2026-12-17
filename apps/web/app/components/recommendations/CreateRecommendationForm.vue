<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import type {
  CreateRecommendationFormValues,
  CreateRecommendationInput,
  PageType
} from '~/types/recommendations'
import { ApiFetchError } from '~/composables/useApiFetch'
import { CreateRecommendationSchema } from '~/types/recommendations'

const emit = defineEmits<{
  created: [id: number]
}>()

const { t, te } = useI18n()
const localePath = useLocalePath()
const { createRecommendation, listCategories } = useRecommendationsApi()

const form = reactive({
  title: '',
  creator_names: '',
  page_type: 'STANDALONE_WORK' as PageType,
  description: '',
  external_reference_url: '',
  cover_image_url: '',
  categories: [] as number[],
  is_canonical: false
})

const schema = CreateRecommendationSchema

const isSubmitting = ref(false)
const serverErrorText = ref('')
const serverFieldErrors = ref<Record<string, string>>({})

const { data: categoriesData } = await useAsyncData('create-form-categories', () =>
  listCategories('BOOK')
)

const categoryItems = computed(() =>
  (categoriesData.value ?? []).map(category => ({
    label: category.name,
    value: category.id
  }))
)

const pageTypeItems = computed(() => [
  {
    label: t('recommendations.pageType.standalone'),
    value: 'STANDALONE_WORK' as PageType,
    description: t('recommendations.create.pageTypeStandaloneHelp')
  },
  {
    label: t('recommendations.pageType.series'),
    value: 'RECOGNIZED_SERIES' as PageType,
    description: t('recommendations.create.pageTypeSeriesHelp')
  }
])

const fieldError = (name: string) => serverFieldErrors.value[name]

/**
 * Zod messages are i18n keys; API validation messages are already localized
 * server-side. Translate only known keys and pass other strings through.
 */
function translateIssue(message?: string) {
  if (!message) {
    return undefined
  }
  return te(message) ? t(message) : message
}

function firstString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const message = firstString(item)
      if (message) {
        return message
      }
    }
  }
  return undefined
}

const SERVER_FIELD_KEYS = [
  'title',
  'creator_names',
  'page_type',
  'description',
  'external_reference_url',
  'cover_image_url',
  'categories',
  'is_canonical'
] as const

function applyServerError(error: unknown) {
  serverFieldErrors.value = {}
  serverErrorText.value = ''

  const data = error instanceof ApiFetchError ? error.data : undefined

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const payload = data as Record<string, unknown>

    for (const key of SERVER_FIELD_KEYS) {
      const message = firstString(payload[key])
      if (message) {
        serverFieldErrors.value[key] = message
      }
    }

    const generalMessage
      = firstString(payload.detail)
        ?? firstString(payload.non_field_errors)
        ?? firstString(payload)

    if (generalMessage) {
      serverErrorText.value = generalMessage
    }
  }

  if (!serverErrorText.value && !Object.keys(serverFieldErrors.value).length) {
    serverErrorText.value = t('recommendations.create.errorFallback')
  }
}

function buildPayload(): CreateRecommendationInput {
  const externalReference = form.external_reference_url.trim()
  const coverImage = form.cover_image_url.trim()

  return {
    title: form.title.trim(),
    creator_names: form.creator_names.trim(),
    page_type: form.page_type,
    description: form.description.trim(),
    external_reference_url: externalReference ? externalReference : null,
    cover_image_url: coverImage ? coverImage : null,
    categories: [...form.categories],
    is_canonical: form.is_canonical
  }
}

async function onSubmit(_event: FormSubmitEvent<CreateRecommendationFormValues>) {
  if (isSubmitting.value) {
    return
  }

  isSubmitting.value = true
  serverErrorText.value = ''
  serverFieldErrors.value = {}

  try {
    const response = await createRecommendation(buildPayload())
    const created = response.recommendation
    emit('created', created.id)
  } catch (error) {
    applyServerError(error)
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <UForm
    :schema="schema"
    :state="form"
    class="space-y-6"
    @submit="onSubmit"
  >
    <UFormField
      :label="t('recommendations.create.titleLabel')"
      name="title"
      required
      :error="fieldError('title')"
    >
      <UInput
        id="create-title"
        v-model="form.title"
        name="title"
        type="text"
        size="xl"
        class="w-full"
        :placeholder="t('recommendations.create.titlePlaceholder')"
        autocomplete="off"
      />
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UFormField
      :label="t('recommendations.create.creatorLabel')"
      name="creator_names"
      required
      :error="fieldError('creator_names')"
      :help="t('recommendations.create.creatorHelp')"
    >
      <UInput
        id="create-creator"
        v-model="form.creator_names"
        name="creator_names"
        type="text"
        size="xl"
        class="w-full"
        :placeholder="t('recommendations.create.creatorPlaceholder')"
        autocomplete="off"
      />
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UFormField
      :label="t('recommendations.create.pageTypeLabel')"
      name="page_type"
      required
      :error="fieldError('page_type')"
    >
      <div
        id="create-page-type"
        class="w-full"
      >
        <URadioGroup
          v-model="form.page_type"
          :items="pageTypeItems"
          value-key="value"
          orientation="horizontal"
          name="page_type"
        />
      </div>
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UFormField
      :label="t('recommendations.create.descriptionLabel')"
      name="description"
      :error="fieldError('description')"
      :help="t('recommendations.create.descriptionHelp')"
    >
      <UTextarea
        id="create-description"
        v-model="form.description"
        name="description"
        size="xl"
        class="w-full"
        :rows="5"
        :maxlength="5000"
        :placeholder="t('recommendations.create.descriptionPlaceholder')"
      />
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UFormField
      :label="t('recommendations.create.externalUrlLabel')"
      name="external_reference_url"
      :error="fieldError('external_reference_url')"
      :help="t('recommendations.create.externalUrlHelp')"
    >
      <UInput
        id="create-external-url"
        v-model="form.external_reference_url"
        name="external_reference_url"
        type="url"
        size="xl"
        class="w-full"
        :placeholder="t('recommendations.create.externalUrlPlaceholder')"
        autocomplete="off"
      />
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UFormField
      :label="t('recommendations.create.coverUrlLabel')"
      name="cover_image_url"
      :error="fieldError('cover_image_url')"
      :help="t('recommendations.create.coverUrlHelp')"
    >
      <UInput
        id="create-cover-url"
        v-model="form.cover_image_url"
        name="cover_image_url"
        type="url"
        size="xl"
        class="w-full"
        :placeholder="t('recommendations.create.coverUrlPlaceholder')"
        autocomplete="off"
      />
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UFormField
      :label="t('recommendations.create.categoriesLabel')"
      name="categories"
      :error="fieldError('categories')"
      :help="t('recommendations.create.categoriesHelp')"
    >
      <USelect
        id="create-categories"
        v-model="form.categories"
        :items="categoryItems"
        value-key="value"
        multiple
        size="xl"
        class="w-full"
        :placeholder="t('recommendations.create.categoriesPlaceholder')"
      />
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UFormField
      name="is_canonical"
      :error="fieldError('is_canonical')"
    >
      <div class="rounded-xl border border-rule bg-vellum/70 p-4">
        <UCheckbox
          id="create-is-canonical"
          v-model="form.is_canonical"
          name="is_canonical"
          :label="t('recommendations.create.canonicalLabel')"
        />
        <p class="mt-2 text-sm leading-6 text-ink-muted">
          {{ t('recommendations.create.canonicalHelp') }}
        </p>
      </div>
      <template #error="{ error }">
        {{ translateIssue(error as string) }}
      </template>
    </UFormField>

    <UAlert
      v-if="serverErrorText"
      role="alert"
      color="error"
      variant="soft"
      :description="serverErrorText"
    />

    <div class="flex flex-col gap-3 sm:flex-row">
      <UButton
        type="submit"
        :loading="isSubmitting"
        :disabled="isSubmitting"
        :label="isSubmitting ? t('recommendations.create.submitting') : t('recommendations.create.submit')"
        size="xl"
        trailing-icon="i-lucide-arrow-right"
        class="sm:w-auto"
      />
      <UButton
        :to="localePath('/recommendations')"
        :label="t('recommendations.create.cancel')"
        color="neutral"
        variant="ghost"
        size="xl"
        class="sm:w-auto"
      />
    </div>
  </UForm>
</template>
