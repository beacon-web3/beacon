import { z } from 'zod'

export const CONTENT_TYPES = [
  'BOOK',
  'MOVIE',
  'SERIES',
  'PODCAST',
  'GAME',
  'APP',
  'TECH'
] as const

export const PAGE_TYPES = ['STANDALONE_WORK', 'RECOGNIZED_SERIES'] as const

export const RECOMMENDATION_STATUSES = ['ACTIVE', 'INACTIVE'] as const

export const DUPLICATE_RISK_STATUSES = [
  'LOW_RISK',
  'HIGH_RISK',
  'NEEDS_REVIEW'
] as const

export const REVIEW_STATUSES = [
  'NOT_REQUIRED',
  'PENDING',
  'APPROVED',
  'REJECTED'
] as const

export const BADGE_TIERS = ['BRONZE', 'SILVER', 'GOLD', 'DIAMOND'] as const

export type ContentType = (typeof CONTENT_TYPES)[number]
export type PageType = (typeof PAGE_TYPES)[number]
export type RecommendationStatus = (typeof RECOMMENDATION_STATUSES)[number]
export type DuplicateRiskStatus = (typeof DUPLICATE_RISK_STATUSES)[number]
export type ReviewStatus = (typeof REVIEW_STATUSES)[number]
export type BadgeTier = (typeof BADGE_TIERS)[number]

export type Category = {
  id: number
  name: string
  slug: string
  content_type?: ContentType | null
}

export type AccountRef = {
  username: string
  display_name: string
  avatar_url: string | null
}

export type RecommendationSummary = {
  id: number
  title: string
  creator_names: string
  content_type: ContentType
  page_type: PageType
  status: RecommendationStatus
  support_count: number
  categories: Category[]
  cover_image_url: string | null
  created_at: string
}

export type RecommendationDetail = {
  id: number
  creator: AccountRef | null
  content_type: ContentType
  page_type: PageType
  title: string
  title_normalized: string
  creator_names: string
  creator_names_normalized: string
  description: string
  external_reference_url: string | null
  cover_image_url: string | null
  categories: Category[]
  metadata: Record<string, unknown>
  release_year: number | null
  language: string
  runtime_minutes: number | null
  season_count: number | null
  episode_count: number | null
  platform: string
  edition_format: string
  status: RecommendationStatus
  is_canonical: boolean
  duplicate_risk_status: DuplicateRiskStatus
  review_status: ReviewStatus
  current_recommender: AccountRef | null
  recommendation_cycle_number: number
  activated_at: string | null
  deactivated_at: string | null
  last_support_at: string | null
  support_count: number
  on_chain_program_account: string | null
  on_chain_recommendation_seed: string | null
  created_at: string
  updated_at: string
}

/** Detail endpoints return summary fields for anonymous requests. */
export type RecommendationView = RecommendationSummary | RecommendationDetail

export type PaginatedEnvelope<T> = {
  results: T[]
  count: number
  page: number
  page_size: number
}

export type RecommendationListEnvelope = PaginatedEnvelope<RecommendationSummary>

export type RecommendationEnvelope = {
  recommendation: RecommendationView
}

export type SupportEntry = {
  id: number
  supporter_number: number
  amount_lamports: number
  recommendation_cycle_number: number
  created_at: string
}

export type Badge = {
  id: number
  account: AccountRef
  recommendation: RecommendationSummary
  tier: BadgeTier
  earned_at: string
}

export type BookmarkEntry = {
  id: number
  recommendation: RecommendationSummary
  created_at: string
}

export type RecommendationListParams = {
  page?: number
  page_size?: number
  search?: string
  category?: string
  ordering?: string
  status?: RecommendationStatus
  page_type?: PageType
  creator?: string
  is_canonical?: 'true' | 'false'
}

export type CreateRecommendationInput = {
  title: string
  creator_names: string
  page_type: PageType
  description?: string
  external_reference_url?: string | null
  cover_image_url?: string | null
  categories?: number[]
  is_canonical?: boolean
}

export type UpdateRecommendationInput = Partial<
  Omit<CreateRecommendationInput, 'is_canonical'>
>

export const CreateRecommendationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'validation.titleRequired')
    .max(255, 'validation.titleTooLong'),
  creator_names: z
    .string()
    .trim()
    .min(1, 'validation.creatorRequired')
    .max(255, 'validation.creatorTooLong'),
  page_type: z.enum(PAGE_TYPES),
  description: z.string().trim().max(5000, 'validation.descriptionTooLong'),
  external_reference_url: z
    .union([z.string().url('validation.invalidUrl'), z.literal('')])
    .nullable()
    .optional(),
  cover_image_url: z
    .union([z.string().url('validation.invalidUrl'), z.literal('')])
    .nullable()
    .optional(),
  categories: z.array(z.number().int().positive()).max(10, 'validation.tooManyCategories'),
  is_canonical: z.boolean()
})

export type CreateRecommendationFormValues = z.infer<
  typeof CreateRecommendationSchema
>
