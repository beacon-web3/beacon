/**
 * Validates a same-site redirect target such as `?redirect=/recommendations/create`
 * or the social-auth `next` value.
 *
 * Returns the path when it is safe to navigate to, otherwise `undefined`
 * (callers fall back to their default target). Rejects absolute URLs and
 * protocol-relative `//host` values so the query parameter cannot turn a
 * login or callback into an open redirect.
 */
export function sanitizeLocalRedirect(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0) {
    return undefined
  }

  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return undefined
  }

  return value
}
