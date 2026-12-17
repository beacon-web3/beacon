/**
 * Login wall: routes that require a signed-in account redirect anonymous
 * visitors to `/login?redirect=<original path>`.
 *
 * The decision only runs on the client. The SSR pass does not forward the
 * incoming session cookie to the API, so the server cannot tell a signed-in
 * visitor from an anonymous one — redirecting there would bounce everyone.
 *
 * Running from middleware (before the page component mounts) instead of from
 * inside the page's own setup is what makes the wall actually render: a
 * `navigateTo` fired while the page is hydrating updates the URL but leaves
 * the original page on screen.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) {
    return
  }

  const accountStore = useAccountStore()
  const localePath = useLocalePath()

  if (accountStore.status !== 'success') {
    await accountStore.fetchAccount()
  }

  if (!accountStore.isLoggedIn) {
    // localePath keeps French visitors on /fr/login instead of bouncing
    // them onto the default-locale login page.
    return navigateTo({ path: localePath('/login'), query: { redirect: to.fullPath } })
  }
})
