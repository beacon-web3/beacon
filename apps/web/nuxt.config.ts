// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxtjs/i18n',
    '@nuxt/ui',
    '@pinia/nuxt',
    '@vue-solana/nuxt'
  ],

  // Resolve components by filename (e.g. `recommendations/RecommendationCard.vue`
  // as <RecommendationCard>). The default pathPrefix would register it as
  // <RecommendationsRecommendationCard>, and every existing usage in this app
  // already references components by filename.
  components: [{ path: '~/components', pathPrefix: false }],

  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css'],

  runtimeConfig: {
    captchaSecret: '',
    public: {
      apiBaseUrl: 'http://127.0.0.1:8000',
      captchaEnabled: false
    }
  },

  routeRules: {
    '/': { prerender: true }
  },

  compatibilityDate: '2025-01-15',

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  i18n: {
    defaultLocale: 'en',
    strategy: 'prefix_except_default',
    langDir: 'locales',
    locales: [
      {
        code: 'en',
        iso: 'en-US',
        name: 'English',
        file: 'en.json',
        dir: 'ltr'
      },
      {
        code: 'fr',
        iso: 'fr-FR',
        name: 'Français',
        file: 'fr.json',
        dir: 'ltr'
      }
    ]
  },

  solana: {
    cluster: 'devnet'
  }
})
