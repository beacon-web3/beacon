# Deployment Environment Variable Checklist

This page is the production checklist for environment variables across the
Beacon backend and frontend. It pairs with plan
`plans/0015-mvp-free-hosting-setup.md` (MVP free hosting setup).

The MVP target stack is:

- **Frontend**: Nuxt on Vercel Hobby
- **Backend**: Django on Vercel Hobby through Vercel Services, sharing one
  project and domain with the frontend (`/api/*` rewrites to the Django service)
- **PostgreSQL**: Neon free tier

## Ground Rule

Secrets go into the hosting provider's dashboard (or a secret manager), never
into committed files, images, or logs. Public variables may appear in frontend
build configuration because they are sent to browsers, but backend secrets must
stay out of the repository and out of the Nuxt runtime.

## Backend Checklist (Django)

Set these in the Vercel project settings for the Django service. The list follows
the variables declared in `apps/api/.env.example` and `apps/api/beacon_api/settings.py`.

| Variable | Value (production) | Secret? |
|---|---|---|
| `DJANGO_SECRET_KEY` | Long random value, generated per environment | Yes |
| `DJANGO_DEBUG` | `false` | No |
| `ALLOWED_HOSTS` | Vercel deployment domain, e.g. `beacon.vercel.app` | No |
| `DATABASE_URL` | Neon pooled connection string | Yes |
| `CORS_ALLOWED_ORIGINS` | Frontend origin(s), e.g. `https://beacon.vercel.app` | No |
| `CSRF_TRUSTED_ORIGINS` | Same frontend origin(s) as CORS | No |
| `FRONTEND_BASE_URL` | Frontend origin, e.g. `https://beacon.vercel.app` | No |
| `SESSION_COOKIE_SECURE` | `true` | No |
| `CSRF_COOKIE_SECURE` | `true` | No |
| `SECURE_SSL_REDIRECT` | `true` | No |
| `SECURE_HSTS_SECONDS` | `31536000` (1 year) once HTTPS is verified | No |
| `SECURE_HSTS_INCLUDE_SUBDOMAINS` | `true` | No |
| `SECURE_HSTS_PRELOAD` | `true` only when committing to HSTS preload | No |
| `CAPTCHA_ENABLED` | `true` before public traffic | No |
| `CAPTCHA_SECRET` | Shared secret for Cap proof-of-work captcha JWT signing (same value as frontend) | Yes |
| `EMAIL_BACKEND` | `django.core.mail.backends.smtp.EmailBackend` | No |
| `EMAIL_HOST` / `EMAIL_PORT` / `EMAIL_HOST_USER` / `EMAIL_HOST_PASSWORD` / `EMAIL_USE_TLS` / `EMAIL_USE_SSL` | Google SMTP: host `smtp.gmail.com`, port `587`, `EMAIL_USE_TLS=true`, `EMAIL_USE_SSL=false`; user is the Gmail address, password is a 16-char Gmail app password | Yes (user/password) |
| `DEFAULT_FROM_EMAIL` | Gmail address used as the sender | No |
| `GOOGLE_OAUTH_CLIENT_ID` | Google OAuth client ID (not required for MVP — Google OAuth dropped from MVP scope 2026-08-04) | No (public by design) |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Google OAuth client secret (not required for MVP) | Yes |
| `GOOGLE_OAUTH_REDIRECT_URI` | API redirect URI registered in Google Console (not required for MVP) | No |
| `EMAIL_VERIFICATION_MAX_ATTEMPTS` | `5` (default) | No |
| `AUTH_*_THROTTLE_RATE` | Keep defaults unless tuned | No |

Notes:

- `DJANGO_DEBUG=false` makes Django require `DJANGO_SECRET_KEY`, enforce
  `ALLOWED_HOSTS`, and use the SMTP email backend instead of the console
  backend. See `apps/api/README.md` for the full auth configuration.
- HSTS and secure-cookie settings only take effect over HTTPS. Verify the Vercel
  URL is HTTPS before enabling them.
- Frontend and backend share one Vercel domain, so browser API requests are
  same-site. `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` can use the
  deployment domain, and session cookies flow without cross-site handling.
- Vercel runs `collectstatic` during build but not migrations. Run
  `python manage.py migrate` once against the Neon database after deploying.
- Use the Neon pooled connection string; Neon compute scales to zero after idle
  and reconnects on demand.
- Vercel Hobby pauses when free-tier usage is exceeded rather than billing; the
  plan is not charged on demand.
- Do not reuse the local `.env.example` values in production.

## Frontend Checklist (Nuxt)

Set these in the Vercel project settings:

| Variable | Value (production) | Secret? |
|---|---|---|
| `NUXT_PUBLIC_API_BASE_URL` | Same Vercel domain, e.g. `https://beacon.vercel.app` (`/api/*` rewrites to Django) | No |
| `NUXT_PUBLIC_CAPTCHA_ENABLED` | `true` to match backend `CAPTCHA_ENABLED` — controls the "Protected by CAPTCHA" notice in the auth form | No |
| `NUXT_CAPTCHA_SECRET` | Shared secret for Cap proof-of-work captcha JWT signing (same value as backend) | Yes |
| `NUXT_PUBLIC_SOLANA_CLUSTER` | `devnet` for testing (default); `mainnet` for production | No |

`NUXT_PUBLIC_*` variables are embedded in the browser bundle, so they must not
contain secrets. `NUXT_PUBLIC_API_BASE_URL` drives the shared `useApiFetch()`
transport in `apps/web/`; the Nuxt server reads `NUXT_CAPTCHA_SECRET` to sign Cap
proof-of-work captcha tokens. `NUXT_PUBLIC_SOLANA_CLUSTER` sets the Solana
cluster used by `@vue-solana/nuxt` (default `devnet`). Never put a wallet,
payer, or secret key in public runtime config.

## Verification

1. Every variable above is set in the provider dashboards, with secrets entered
   as secret values (never in code or committed `.env` files).
2. `GET https://<deployment-domain>/api/health/` returns `200 OK` with
   `{"status": "ok"}` without authentication.
3. The frontend build succeeds with `NUXT_PUBLIC_API_BASE_URL` pointing at the
   deployed API.
4. Signup, login, password reset, and email verification all work end to end
   from the deployed frontend (Google social auth is out of MVP scope).

## Operations: Cold Start And Rollback

- **Cold start**: Vercel serverless functions and Neon compute scale to zero
  after idle. The first request after inactivity can take several seconds while
  the function and database spin up; subsequent requests are fast. This is
  expected free-tier behavior, not a defect. Verify it by leaving the site idle
  for several minutes, then loading a page and watching first-response time in
  the Vercel dashboard.
- **Rollback**: Vercel deployments are immutable. To roll back, redeploy a
  previous production deployment from the Vercel dashboard (or revert the
  commit and redeploy). For the database, restore from a Neon backup or
  `pg_dump` snapshot; for schema changes, reverse with Django migrations
  (`python manage.py migrate <previous>`) after backing up the database.
