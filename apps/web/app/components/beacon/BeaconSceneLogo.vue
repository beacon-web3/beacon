<script setup lang="ts">
// The scene's brand mark. Only the "B" is markup: its star is the beacon the
// fireflies light on the canvas, aligned to the star anchor in this viewBox
// (see LOGO in utils/beacon-scene/logo-writer.ts). The B starts hidden behind
// its writing mask and is written by the beacon's light. The `.logo-route`,
// `.logo-sheen` and `.logo-spark` classes are the logo writer's hooks.
defineProps<{ label: string }>()

// one scene per page, but keep the SVG ids unique anyway
const id = useId()
const sid = (name: string) => `beacon-logo-${id}-${name}`
const url = (name: string) => `url(#${sid(name)})`
</script>

<template>
  <!-- viewBox spans the B and its star; the star's centre is at (882, 378) -->
  <svg
    viewBox="345 232 675 720"
    role="img"
    :aria-label="label"
  >
    <defs>
      <linearGradient
        :id="sid('fill')"
        x1="1"
        y1="0"
        x2="0"
        y2="1"
      >
        <stop
          offset="0"
          stop-color="#ffffff"
        />
        <stop
          offset="1"
          stop-color="#d9d8e0"
        />
      </linearGradient>
      <radialGradient
        :id="sid('glow')"
        cx="0.5"
        cy="0.5"
        r="0.5"
      >
        <stop
          offset="0"
          stop-color="#fff6d6"
          stop-opacity="1"
        />
        <stop
          offset="0.18"
          stop-color="#ffd98a"
          stop-opacity=".75"
        />
        <stop
          offset="0.5"
          stop-color="#ffb84d"
          stop-opacity=".18"
        />
        <stop
          offset="1"
          stop-color="#ff9a2e"
          stop-opacity="0"
        />
      </radialGradient>
      <filter
        :id="sid('soft')"
        x="-50%"
        y="-50%"
        width="200%"
        height="200%"
      >
        <feGaussianBlur stdDeviation="6" />
      </filter>
      <path
        :id="sid('shape')"
        d="M345 390H690C770 390 815 450 815 540C815 595 792 630 762 650C830 672 862 730 862 790C862 880 790 952 690 952H357C420 895 520 862 680 862C730 862 760 830 760 790C760 745 725 710 680 710H500V620H655C695 620 720 585 720 548C720 505 690 478 655 478H440V760C440 840 400 890 345 928Z"
      />
      <!-- keep the wide pen from touching parts of the letter it hasn't reached yet -->
      <clipPath
        :id="sid('stem-clip')"
        clipPathUnits="userSpaceOnUse"
      >
        <path d="M300 300H452V872L350 944H300Z" />
      </clipPath>
      <clipPath
        :id="sid('upper-clip')"
        clipPathUnits="userSpaceOnUse"
      >
        <path d="M300 300H1000V650H762L680 712V1000H300Z" />
      </clipPath>
      <!-- One continuous pen route, end to end: up the stem from its tail, along
           the top bar, round the upper bowl and out along the middle bar; a hairpin
           back along the bar, round the lower bowl, out to the tip of the swoosh.
           Each piece stays hidden until the pen reaches it (also in the
           prerendered markup, so the letter never flashes before it is written). -->
      <mask
        :id="sid('pen')"
        maskUnits="userSpaceOnUse"
        x="300"
        y="200"
        width="760"
        height="800"
      >
        <g
          fill="none"
          stroke="#fff"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="130"
        >
          <path
            class="logo-route"
            visibility="hidden"
            :clip-path="url('stem-clip')"
            d="M352 912C374 884 392 836 392 760V428"
          />
          <path
            class="logo-route"
            visibility="hidden"
            :clip-path="url('upper-clip')"
            d="M392 428H672C735 428 767 478 767 545C767 615 728 665 672 665H505"
          />
          <path
            class="logo-route"
            visibility="hidden"
            d="M505 665H700C772 670 811 722 811 790C811 862 766 907 690 907H600C500 907 420 922 352 952"
          />
        </g>
      </mask>
    </defs>
    <use
      :href="`#${sid('shape')}`"
      :fill="url('fill')"
      :mask="url('pen')"
    />
    <!-- a warm sheen across the finished letter, as if lit by the beacon -->
    <use
      class="logo-sheen"
      :href="`#${sid('shape')}`"
      fill="#ffe2a6"
      opacity="0"
      style="mix-blend-mode: screen"
    />
    <!-- the pen tip: the beacon's light -->
    <g
      class="logo-spark"
      opacity="0"
    >
      <circle
        r="150"
        :fill="url('glow')"
      />
      <circle
        r="16"
        fill="#fffbea"
        :filter="url('soft')"
      />
      <circle
        r="9"
        fill="#ffffff"
      />
    </g>
  </svg>
</template>
