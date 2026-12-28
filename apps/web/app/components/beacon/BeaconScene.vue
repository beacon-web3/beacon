<script setup lang="ts">
import { createBeaconScene, type BeaconSceneHandle, type SceneMode } from '~/utils/beacon-scene/engine'
import { MESSAGE_DELAY } from '~/utils/beacon-scene/logo-writer'

// The homepage hero: fireflies over a foggy night field gather, swarm by
// swarm, into the star of the Beacon logo, whose light then writes the B and
// reveals the name under it.
// It starts by itself after a moment (scrolling, a scroll key or a click
// starts it early) and never holds the page: scrolling it fully out of view
// mid-sequence jumps to the finished scene. The animation lives in
// utils/beacon-scene; only the coarse mode reaches the template.
const props = defineProps<{
  // id of the section the "See what Beacon is" button scrolls to
  aboutTarget: string
}>()

const { t } = useI18n()
const localePath = useLocalePath()

const sectionEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const logoCmp = ref<ComponentPublicInstance | null>(null)
const nameEl = ref<HTMLElement | null>(null)

const mode = shallowRef<SceneMode>('idle')
const hintVisible = shallowRef(false)
// when the ending plays out, the message waits for the name; otherwise
// (scrolled away, reduced motion) it keeps its short default delay
const messageDelay = shallowRef<string | undefined>()
// the calls to action follow the message
const actionsDelay = shallowRef<string | undefined>()

// The layout hides its header while the scene fills the screen and slides it
// in once the visitor scrolls past the scene. After that it stays, even when
// they scroll back up: by then the animation has finished.
const headerRevealed = useState('beacon-hero-header-revealed', () => false)

let scene: BeaconSceneHandle | null = null
let headerObserver: IntersectionObserver | null = null
let hintTimer: ReturnType<typeof setTimeout> | undefined

const buttonLabel = computed(() => (mode.value === 'idle' ? t('home.beaconScene.playLabel') : t('home.beaconScene.playingLabel')))

onMounted(() => {
  const section = sectionEl.value
  const canvas = canvasEl.value
  const logo = logoCmp.value?.$el as SVGSVGElement | undefined
  if (!section || !canvas || !logo) return

  // a fresh visit to the scene starts with the header hidden; arriving
  // already scrolled past it (e.g. a /#how-it-works link) reveals it at once
  headerRevealed.value = false
  headerObserver = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1]
    if (!e || e.isIntersecting) return
    headerRevealed.value = true
    headerObserver?.disconnect()
    headerObserver = null
    // a little more than the header's 64px: "See what Beacon is" scrolls the
    // next section to just below the header, which leaves the scene's bottom
    // edge exactly on a 64px line, and an edge-touching scene still counts as
    // intersecting
  }, { rootMargin: '-80px 0px 0px 0px' })
  headerObserver.observe(section)

  scene = createBeaconScene({
    scene: section,
    canvas,
    logo,
    name: nameEl.value,
    autoStartDelay: 1.2,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    onModeChange(m, animated) {
      if (m === 'done' && animated) {
        messageDelay.value = `${MESSAGE_DELAY}s`
        actionsDelay.value = `${MESSAGE_DELAY + 0.9}s`
      }
      mode.value = m
      if (m === 'done') hintTimer = setTimeout(() => (hintVisible.value = true), 1400)
    }
  })
})

onBeforeUnmount(() => {
  scene?.destroy()
  scene = null
  headerObserver?.disconnect()
  headerObserver = null
  clearTimeout(hintTimer)
})

function play() {
  scene?.start()
}

// a smooth scroll down to what Beacon is (an instant jump for reduced motion)
function showAbout(event: MouseEvent) {
  const target = document.getElementById(props.aboutTarget)
  if (!target) return
  event.preventDefault()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}
</script>

<template>
  <section
    ref="sectionEl"
    class="beacon-scene"
    :data-mode="mode"
  >
    <canvas
      ref="canvasEl"
      aria-hidden="true"
    />
    <div
      class="beacon-scene-vignette"
      aria-hidden="true"
    />

    <BeaconSceneLogo
      ref="logoCmp"
      class="beacon-scene-logo"
      :class="{ 'is-lit': mode === 'done' }"
      :label="t('home.beaconScene.logoLabel')"
    />

    <!-- revealed by the beacon's light once the B is written; the logo is
         already labelled, so the name isn't announced twice -->
    <p
      ref="nameEl"
      class="beacon-scene-name"
      aria-hidden="true"
    >
      {{ t('home.beaconScene.logoLabel') }}<span class="beacon-scene-name-glint">{{ t('home.beaconScene.logoLabel') }}</span>
    </p>

    <!-- the message, then the calls to action, in one column under the name;
         it sits above the scene's hit button so the buttons can be clicked -->
    <div class="beacon-scene-copy">
      <i18n-t
        keypath="home.beaconScene.finishMessage"
        tag="p"
        class="beacon-scene-message"
        :class="{ 'is-visible': mode === 'done' }"
        :style="{ transitionDelay: messageDelay }"
      >
        <template #lineBreak>
          <br>
        </template>
      </i18n-t>

      <!-- hidden (and out of the tab order) until the scene is done; the
           dark class gives the Nuxt UI buttons their on-dark colours -->
      <div
        class="beacon-scene-actions dark"
        :class="{ 'is-visible': mode === 'done' }"
        :style="{ transitionDelay: mode === 'done' ? actionsDelay : undefined }"
      >
        <UButton
          :to="localePath('/signup')"
          :label="t('home.primaryCta')"
          color="primary"
          size="lg"
          trailing-icon="i-lucide-arrow-right"
          class="justify-center"
        />
        <UButton
          :href="`#${aboutTarget}`"
          :label="t('home.beaconScene.aboutCta')"
          color="neutral"
          variant="outline"
          size="lg"
          class="justify-center"
          @click="showAbout"
        />
      </div>
    </div>

    <div
      class="beacon-scene-hint"
      :class="{ 'is-hidden': !hintVisible }"
      aria-hidden="true"
    >
      <span>{{ t('home.beaconScene.scrollHint') }}</span>
      <span class="beacon-scene-chev" />
    </div>

    <!-- the whole scene is the control: a click only starts the sequence
         early; once it plays, it plays at its own pace -->
    <button
      type="button"
      class="beacon-scene-hit"
      :disabled="mode === 'done'"
      :aria-label="buttonLabel"
      @click="play"
    />
  </section>
</template>

<style scoped>
.beacon-scene {
  --logo-h: clamp(76px, 15svh, 150px);
  --name-gap: 1.75rem;
  --name-size: clamp(1.9rem, 4.4svh, 2.75rem);
  /* the message, its gap and the buttons (set per breakpoint below) */
  --copy-h: 6.375rem;
  /* The logo, name, message and buttons sit as one group a little above the
     middle of the screen (46% of the free space above it, 54% below). The
     canvas reads the logo's position, so the star follows. */
  --group-h: calc(var(--logo-h) + var(--name-gap) + var(--name-size) + 1.1rem + var(--copy-h));
  --logo-top: max(5svh, calc((100svh - var(--group-h)) * 0.46));
  position: relative;
  height: 100vh;
  height: 100svh;
  min-height: 30rem;
  overflow: hidden;
  isolation: isolate;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  background: #07040d;
  color: #e8ecf5;
}

.beacon-scene canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.beacon-scene-vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse 85% 75% at 50% 42%, transparent 55%, rgba(0, 0, 0, 0.55) 100%);
}

.beacon-scene-hit {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  appearance: none;
  background: transparent;
  cursor: pointer;
}

.beacon-scene:not([data-mode='idle']) .beacon-scene-hit {
  cursor: default;
}

.beacon-scene-hit:focus-visible {
  outline: 2px solid #ffd98a;
  outline-offset: -6px;
}

.beacon-scene-hint {
  position: absolute;
  bottom: max(1.75rem, env(safe-area-inset-bottom));
  left: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  transform: translateX(-50%);
  font-size: 0.8rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: rgba(232, 236, 245, 0.72);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.8);
  pointer-events: none;
  transition: opacity 0.8s ease;
}

.beacon-scene-hint.is-hidden {
  opacity: 0;
}

.beacon-scene-chev {
  width: 14px;
  height: 14px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: rotate(45deg);
  animation: beacon-scene-chev 2.2s ease-in-out infinite;
}

@keyframes beacon-scene-chev {
  0%,
  100% {
    transform: translateY(-3px) rotate(45deg);
    opacity: 0.35;
  }

  50% {
    transform: translateY(4px) rotate(45deg);
    opacity: 1;
  }
}

/* Brand mark at top centre; the canvas lights its star. */
.beacon-scene-logo {
  position: absolute;
  top: var(--logo-top);
  left: 50%;
  width: auto;
  height: var(--logo-h);
  aspect-ratio: 675 / 720;
  overflow: visible;
  transform: translateX(-50%);
  pointer-events: none;
  transition: filter 1.8s ease;
}

.beacon-scene-logo.is-lit {
  filter: drop-shadow(0 0 22px rgba(255, 206, 120, 0.28));
}

/* The name under the B. The star's light reveals it left to right: --p
   (0 → 1, set by the logo writer) moves a soft edge across the word, led by
   a warm glint. Plain coloured text and masks only: no background-clip or
   filter, which can paint a box behind the word in some browsers. */
.beacon-scene-name {
  --p: 0;
  --e: calc(var(--p) * 160% - 30%);
  position: absolute;
  top: calc(var(--logo-top) + var(--logo-h) + var(--name-gap));
  left: 50%;
  margin: 0;
  /* centred under the B, not the B-and-star box (the star sits to its right) */
  transform: translateX(calc(-50% - var(--logo-h) * 0.11));
  font-size: var(--name-size);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.03em;
  color: #ecebf1;
  -webkit-mask-image: linear-gradient(90deg, #000 calc(var(--e) - 10%), transparent calc(var(--e) + 10%));
  mask-image: linear-gradient(90deg, #000 calc(var(--e) - 10%), transparent calc(var(--e) + 10%));
  pointer-events: none;
}

.beacon-scene-name-glint {
  position: absolute;
  inset: 0;
  color: #ffd98a;
  -webkit-mask-image: linear-gradient(90deg, transparent calc(var(--e) - 30%), #000 calc(var(--e) - 10%), transparent calc(var(--e) + 6%));
  mask-image: linear-gradient(90deg, transparent calc(var(--e) - 30%), #000 calc(var(--e) - 10%), transparent calc(var(--e) + 6%));
}

.beacon-scene-copy {
  position: absolute;
  z-index: 1;
  top: calc(var(--logo-top) + var(--logo-h) + var(--name-gap) + var(--name-size) + 1.1rem);
  left: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2rem;
  width: max-content;
  max-width: 90vw;
  /* on the B's axis, like the name */
  transform: translateX(calc(-50% - var(--logo-h) * 0.11));
  pointer-events: none;
}

.beacon-scene-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  opacity: 0;
  visibility: hidden;
  transform: translateY(0.5rem);
  transition:
    opacity 1.2s ease,
    transform 1.2s ease,
    visibility 0s linear 1.2s;
}

.beacon-scene-actions.is-visible {
  opacity: 1;
  visibility: visible;
  transform: none;
  pointer-events: auto;
  transition:
    opacity 1.2s ease,
    transform 1.2s ease,
    visibility 0s;
}

@media (max-width: 639px) {
  .beacon-scene-copy {
    gap: 1.5rem;
  }

  /* stacked, equal-width buttons on phones */
  .beacon-scene-actions {
    flex-direction: column;
    align-items: stretch;
  }
}

.beacon-scene-message {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  text-align: center;
  text-shadow: 0 1px 10px rgba(5, 7, 13, 0.7), 0 0 26px rgba(255, 210, 122, 0.35);
  pointer-events: none;
  opacity: 0;
  transition: opacity 2.2s ease 0.25s;
}

.beacon-scene-message.is-visible {
  opacity: 1;
}

@media (min-width: 640px) {
  .beacon-scene-message {
    font-size: 1.25rem;
  }

  .beacon-scene-message br {
    display: none;
  }
}

@media (min-width: 1024px) {
  .beacon-scene-message {
    font-size: 1.5rem;
  }
}

@media (min-width: 640px) and (max-width: 1023px) {
  .beacon-scene {
    --copy-h: 6.06rem;
  }
}

@media (max-width: 639px) {
  .beacon-scene {
    --logo-h: clamp(64px, 11svh, 110px);
    --name-gap: 1.25rem;
    --name-size: 1.65rem;
    /* two-line message and stacked buttons */
    --copy-h: 10.05rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .beacon-scene-chev {
    animation: none;
  }
}
</style>
