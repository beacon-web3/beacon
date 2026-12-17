import { ApiFetchError } from './useApiFetch'

import type {
  Badge,
  BookmarkEntry,
  Category,
  CreateRecommendationInput,
  PaginatedEnvelope,
  RecommendationEnvelope,
  RecommendationListEnvelope,
  RecommendationListParams,
  SupportEntry,
  UpdateRecommendationInput
} from '~/types/recommendations'

type PaginatedParams = {
  page?: number
  page_size?: number
}

function buildQuery(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams()

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') {
      continue
    }
    query.set(key, String(value))
  }

  const serialized = query.toString()
  return serialized ? `?${serialized}` : ''
}

function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `rec-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function useRecommendationsApi() {
  const { apiFetch } = useApiFetch()

  function listRecommendations(params: RecommendationListParams = {}) {
    const query = buildQuery({
      page: params.page,
      page_size: params.page_size,
      search: params.search,
      category: params.category,
      ordering: params.ordering,
      status: params.status,
      page_type: params.page_type,
      creator: params.creator,
      is_canonical: params.is_canonical
    })

    return apiFetch<RecommendationListEnvelope>(`/api/recommendations/${query}`, {
      method: 'GET'
    })
  }

  async function getRecommendation(id: number | string) {
    const response = await apiFetch<RecommendationEnvelope>(
      `/api/recommendations/${id}/`,
      { method: 'GET' }
    )
    return response.recommendation
  }

  function createRecommendation(input: CreateRecommendationInput) {
    return apiFetch<RecommendationEnvelope>('/api/recommendations/', {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    })
  }

  function updateRecommendation(id: number | string, patch: UpdateRecommendationInput) {
    return apiFetch<RecommendationEnvelope>(`/api/recommendations/${id}/`, {
      method: 'PATCH',
      body: patch
    })
  }

  function listSupports(id: number | string, params: PaginatedParams = {}) {
    const query = buildQuery({ page: params.page, page_size: params.page_size })
    return apiFetch<PaginatedEnvelope<SupportEntry>>(
      `/api/recommendations/${id}/supports/${query}`,
      { method: 'GET' }
    )
  }

  function listBadges(id: number | string, params: PaginatedParams = {}) {
    const query = buildQuery({ page: params.page, page_size: params.page_size })
    return apiFetch<PaginatedEnvelope<Badge>>(`/api/recommendations/${id}/badges/${query}`, {
      method: 'GET'
    })
  }

  /**
   * Bookmark the recommendation for the current user.
   *
   * The API answers 409 when the bookmark already exists; that still means
   * "bookmarked", so it resolves to `true` instead of throwing.
   */
  async function bookmark(id: number | string) {
    try {
      await apiFetch<BookmarkEntry>(`/api/recommendations/${id}/bookmark/`, {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() }
      })
      return true
    } catch (error) {
      if (error instanceof ApiFetchError && error.statusCode === 409) {
        return true
      }
      throw error
    }
  }

  /**
   * Remove the current user's bookmark. A 404 (never bookmarked) still means
   * "not bookmarked", so it resolves instead of throwing.
   */
  async function removeBookmark(id: number | string) {
    try {
      await apiFetch<unknown>(`/api/recommendations/${id}/bookmark/`, {
        method: 'DELETE'
      })
    } catch (error) {
      if (error instanceof ApiFetchError && error.statusCode === 404) {
        return false
      }
      throw error
    }
    return true
  }

  /** Whether the current user has bookmarked a recommendation (via my bookmarks). */
  async function isBookmarked(id: number | string) {
    try {
      const response = await apiFetch<PaginatedEnvelope<BookmarkEntry>>(
        `/api/accounts/me/bookmarks/${buildQuery({ page: 1, page_size: 100 })}`,
        { method: 'GET' }
      )
      return response.results.some(entry => entry.recommendation.id === Number(id))
    } catch (error) {
      if (error instanceof ApiFetchError && error.statusCode === 403) {
        return false
      }
      throw error
    }
  }

  function listCategories(contentType?: string) {
    const query = buildQuery({ content_type: contentType })
    return apiFetch<Category[]>(`/api/categories/${query}`, { method: 'GET' })
  }

  return {
    bookmark,
    createRecommendation,
    getRecommendation,
    isBookmarked,
    listBadges,
    listCategories,
    listRecommendations,
    listSupports,
    removeBookmark,
    updateRecommendation
  }
}
