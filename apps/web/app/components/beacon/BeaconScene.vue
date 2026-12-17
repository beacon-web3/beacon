<script setup lang="ts">
const { t } = useI18n()

type State = 'idle' | 'swarm' | 'form' | 'recede' | 'bloom' | 'done'

interface Point {
  x: number
  y: number
}

interface Firefly {
  x: number
  y: number
  angle: number
  baseSpeed: number
  speed: number
  wanderT: number
  wanderFreq: number
  driftBias: number
  size: number
  flickerPhase: number
  flickerSpeed: number
  // swarm / flock
  flockDelay: number
  lateralOffset: number
  approach: number
  orbitAngle: number
  orbitSpeed: number
  joinTime: number
  // form / recede targets
  targetX: number
  targetY: number
  recedeBaseX: number
  recedeBaseY: number
  // mouse-flee velocity, decays back to 0 once the cursor moves on
  fleeVx: number
  fleeVy: number
}

interface BgStar {
  x: number
  y: number
  r: number
  phase: number
  speed: number
}

const state = shallowRef<State>('idle')
// The scene plays once per load: only the initial idle state accepts a
// click, so a finished run stays finished and its payoff line stays up.
const isInteractive = computed(() => state.value === 'idle')

const sectionEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)

// Animation state lives outside Vue reactivity: it changes every frame and
// only the coarse `state` machine needs to reach the template (for the
// button's disabled/cursor/aria state).
let ctx: CanvasRenderingContext2D | null = null
let W = 0
let H = 0
let DPR = 1
let rafId = 0
let inView = false
let stateStart = 0
let recedeScale = 1
let starCenter: Point = { x: 0, y: 0 }
let finalCenter: Point = { x: 0, y: 0 }
let swarmStart: Point = { x: 0, y: 0 }
let durations = { swarm: 7000, form: 2600, recede: 1900, bloom: 750 }
let fireflies: Firefly[] = []
let bgStars: BgStar[] = []
// mouse-flee (desktop): cursor position in section-relative CSS pixels.
// Non-reactive on purpose — it changes on every pointer event.
let pointerActive = false
let pointerX = 0
let pointerY = 0
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null

// ---------- helpers ----------
function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3)
}

function easeInCubic(t: number) {
  return t * t * t
}

function starVertices(cx: number, cy: number, outerR: number, innerR: number, spikes: number) {
  const verts: Point[] = []
  const step = Math.PI / spikes
  let rot = -Math.PI / 2
  for (let i = 0; i < spikes; i++) {
    verts.push({ x: cx + Math.cos(rot) * outerR, y: cy + Math.sin(rot) * outerR })
    rot += step
    verts.push({ x: cx + Math.cos(rot) * innerR, y: cy + Math.sin(rot) * innerR })
    rot += step
  }
  return verts
}

function starOutlinePoints(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  count: number
) {
  const verts = starVertices(cx, cy, outerR, innerR, spikes)
  const segLens: number[] = []
  let total = 0
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i]!
    const b = verts[(i + 1) % verts.length]!
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    segLens.push(d)
    total += d
  }
  const pts: Point[] = []
  for (let i = 0; i < count; i++) {
    let dist = (i / count) * total
    let segIdx = 0
    while (dist > segLens[segIdx]!) {
      dist -= segLens[segIdx]!
      segIdx++
      if (segIdx >= segLens.length) {
        segIdx = segLens.length - 1
        break
      }
    }
    const a = verts[segIdx]!
    const b = verts[(segIdx + 1) % verts.length]!
    const t = segLens[segIdx]! > 0 ? dist / segLens[segIdx]! : 0
    pts.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) })
  }
  return pts
}

function shuffle<T>(arr: T[]) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = arr[i]!
    arr[i] = arr[j]!
    arr[j] = tmp
  }
  return arr
}

// ---------- fireflies ----------
function computeFireflyCount() {
  const area = W * H
  return Math.max(40, Math.min(180, Math.round(area / 9000)))
}

function spawnWander(f: Firefly) {
  f.x = rand(0, W)
  // bias toward the bottom of the screen, like fireflies near the ground
  f.y = H * (1 - Math.pow(Math.random(), 2))
  f.angle = rand(0, Math.PI * 2)
  f.baseSpeed = rand(0.12, 0.4)
  f.speed = f.baseSpeed
  f.wanderT = rand(0, 100)
  f.wanderFreq = rand(0.006, 0.014)
  f.driftBias = rand(-0.015, -0.045) // gentle upward drift, like rising off the grass
  f.fleeVx = 0
  f.fleeVy = 0
}

function buildFireflies() {
  const count = computeFireflyCount()
  fireflies = []
  for (let i = 0; i < count; i++) {
    const f: Firefly = {
      x: 0,
      y: 0,
      angle: 0,
      baseSpeed: 0,
      speed: 0,
      wanderT: 0,
      wanderFreq: 0,
      driftBias: 0,
      size: rand(0.5, 1.1),
      flickerPhase: rand(0, Math.PI * 2),
      flickerSpeed: rand(0.02, 0.05),
      flockDelay: 0,
      lateralOffset: rand(-1, 1),
      approach: rand(0.06, 0.13),
      orbitAngle: rand(0, Math.PI * 2),
      orbitSpeed: rand(0.06, 0.14) * (Math.random() < 0.5 ? 1 : -1),
      joinTime: 0,
      targetX: 0,
      targetY: 0,
      recedeBaseX: 0,
      recedeBaseY: 0,
      fleeVx: 0,
      fleeVy: 0
    }
    spawnWander(f)
    fireflies.push(f)
  }
}

// ---------- background static stars ----------
function buildBgStars() {
  bgStars = []
  for (let i = 0; i < 60; i++) {
    bgStars.push({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.2 + 0.3,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.6
    })
  }
}

// ---------- state machine ----------
// idle -> swarm -> form -> recede -> bloom -> done (terminal until reload)
function goState(s: State, now: number) {
  state.value = s
  stateStart = now

  if (s === 'swarm') {
    let sx = 0
    let sy = 0
    fireflies.forEach((f) => {
      sx += f.x
      sy += f.y
    })
    swarmStart = { x: sx / fireflies.length, y: sy / fireflies.length }
    fireflies.forEach((f) => {
      f.flockDelay = Math.pow(Math.random(), 1.6)
      f.lateralOffset = rand(-1, 1)
      f.orbitAngle = rand(0, Math.PI * 2)
      // a handful join immediately as the flock's core, the rest trickle in
      // over the first ~70% of the swarm phase
      f.joinTime = Math.pow(Math.random(), 0.6) * 0.7
    })
  } else if (s === 'form') {
    starCenter = { x: W * 0.84, y: H * 0.18 }
    const outerR = Math.min(W, H) * 0.055
    const innerR = outerR * 0.4
    const pts = shuffle(starOutlinePoints(starCenter.x, starCenter.y, outerR, innerR, 4, fireflies.length))
    fireflies.forEach((f, i) => {
      f.targetX = pts[i]!.x
      f.targetY = pts[i]!.y
    })
  } else if (s === 'recede') {
    fireflies.forEach((f) => {
      f.recedeBaseX = f.x
      f.recedeBaseY = f.y
    })
    finalCenter = { x: W * 0.84, y: H * 0.18 }
  } else if (s === 'idle') {
    fireflies.forEach(spawnWander)
  }
}

function flockPath(t: number): Point {
  const target = { x: W * 0.84, y: H * 0.18 }
  const overallEase = easeInOutCubic(t)
  const baseX = lerp(swarmStart.x, target.x, overallEase)
  const baseY = lerp(swarmStart.y, target.y, overallEase)
  // sweeps left/right and up/down several times, settling as it nears the
  // target — like a flock banking before landing
  const sweepCyclesX = 5.9
  const sweepCyclesY = 3.8
  const ampX = W * 0.24 * Math.pow(1 - t, 2)
  const ampY = H * 0.14 * Math.pow(1 - t, 2)
  const phaseX = t * Math.PI * 2 * sweepCyclesX
  const phaseY = t * Math.PI * 2 * sweepCyclesY + 1.1
  return {
    x: baseX + Math.sin(phaseX) * ampX,
    y: baseY + Math.sin(phaseY) * ampY
  }
}

// ---------- update ----------
// Mouse-flee constants: the impulse is applied every frame the cursor stays
// close, so it stays small and lets friction cap the resulting speed well
// below a visible streak.
const FLEE_FRICTION = 0.86 // per-frame decay of the flee velocity
const FLEE_FORCE = 1.1 // point-blank impulse, scaled by falloff²
const FLEE_MAX_SPEED = 7 // hard cap in px/frame so nothing rockets away
const FLEE_CURL = 0.45 // sideways bias so the scatter isn't a perfect radial burst

function fleeRadius() {
  return Math.max(110, Math.min(W, H) * 0.32)
}

function fleeStep(f: Firefly) {
  if (pointerActive) {
    const dx = f.x - pointerX
    const dy = f.y - pointerY
    const d = Math.hypot(dx, dy)
    const radius = fleeRadius()
    if (d < radius) {
      const falloff = 1 - d / radius
      const push = falloff * falloff * FLEE_FORCE
      // fall back to the firefly's own heading if it sits exactly on the
      // cursor, so a 0-length direction can never produce NaN
      const inv = d > 0.001 ? 1 / d : 0
      const ux = inv ? dx * inv : Math.cos(f.angle)
      const uy = inv ? dy * inv : Math.sin(f.angle)
      const curl = FLEE_CURL * f.lateralOffset
      f.fleeVx += (ux - uy * curl) * push
      f.fleeVy += (uy + ux * curl) * push
    }
  }

  if (f.fleeVx === 0 && f.fleeVy === 0) return
  const speed = Math.hypot(f.fleeVx, f.fleeVy)
  if (speed > FLEE_MAX_SPEED) {
    f.fleeVx = (f.fleeVx / speed) * FLEE_MAX_SPEED
    f.fleeVy = (f.fleeVy / speed) * FLEE_MAX_SPEED
  }
  f.x += f.fleeVx
  f.y += f.fleeVy
  f.fleeVx *= FLEE_FRICTION
  f.fleeVy *= FLEE_FRICTION
  if (Math.abs(f.fleeVx) < 0.01) f.fleeVx = 0
  if (Math.abs(f.fleeVy) < 0.01) f.fleeVy = 0
}

function wanderStep(f: Firefly) {
  f.wanderT += f.wanderFreq
  // smooth meandering turn, like a firefly drifting on air currents
  f.angle += Math.sin(f.wanderT * 2.1 + f.flickerPhase) * 0.045
  // occasional erratic dart, real fireflies don't move in smooth lines
  if (Math.random() < 0.012) f.angle += rand(-0.9, 0.9)
  // speed pulses between a slow hover and a quicker dart
  f.speed = f.baseSpeed * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(f.wanderT * 1.6)))
  f.x += Math.cos(f.angle) * f.speed
  f.y += Math.sin(f.angle) * f.speed + f.driftBias
  // occasionally nudge the drift bias so vertical motion isn't monotonic
  if (Math.random() < 0.008) f.driftBias = rand(-0.05, 0.03)

  // seamless wraparound at the edges, no bounce
  const pad = 15
  if (f.x < -pad) f.x = W + pad
  else if (f.x > W + pad) f.x = -pad
  if (f.y < -pad) f.y = H + pad
  else if (f.y > H + pad) f.y = -pad
}

function updateSwarm(now: number) {
  const t = Math.min(1, (now - stateStart) / durations.swarm)
  const tailStrength = 0.32 // how far back in time the tail reaches
  const baseWidth = Math.min(W, H) * 0.05
  fireflies.forEach((f) => {
    if (t < f.joinTime) {
      // hasn't joined the flock yet — keep wandering independently
      wanderStep(f)
      return
    }
    const ti = Math.max(0, t - f.flockDelay * tailStrength)
    const pos = flockPath(ti)
    const posAhead = flockPath(Math.min(1, ti + 0.01))
    const dx = posAhead.x - pos.x
    const dy = posAhead.y - pos.y
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len // perpendicular to travel direction
    const tnx = dx / len
    const tny = dy / len // tangent, along travel direction

    // orbiting corkscrew around the path line, for a sense of 3D depth
    f.orbitAngle += f.orbitSpeed
    const orbitR = baseWidth * 0.55 * (1 - f.flockDelay * 0.4)
    const orbitPerp = Math.cos(f.orbitAngle) * orbitR
    const orbitTangent = Math.sin(f.orbitAngle) * orbitR * 0.6

    const widthNow = baseWidth * (1 - f.flockDelay * 0.55)
    const lateral = f.lateralOffset * widthNow + orbitPerp

    const tx = pos.x + nx * lateral + tnx * orbitTangent
    const ty = pos.y + ny * lateral + tny * orbitTangent
    f.x += (tx - f.x) * f.approach
    f.y += (ty - f.y) * f.approach
  })
  if (t >= 1) goState('form', now)
}

function updateForm(now: number) {
  const t = Math.min(1, (now - stateStart) / durations.form)
  fireflies.forEach((f) => {
    // same exponential chase used in the swarm, just re-aimed at the star
    // point — continuing the same motion rule keeps velocity continuous
    // across the handoff
    f.x += (f.targetX - f.x) * f.approach
    f.y += (f.targetY - f.y) * f.approach
  })
  if (t >= 1) goState('recede', now)
}

function updateRecede(now: number) {
  const t = Math.min(1, (now - stateStart) / durations.recede)
  const ease = easeInCubic(t)
  recedeScale = lerp(1, 0.015, ease)
  fireflies.forEach((f) => {
    f.x = finalCenter.x + (f.recedeBaseX - starCenter.x) * recedeScale
    f.y = finalCenter.y + (f.recedeBaseY - starCenter.y) * recedeScale
  })
  if (t >= 1) goState('bloom', now)
}

function updateBloom(now: number) {
  if (now - stateStart >= durations.bloom) goState('done', now)
}

// ---------- draw ----------
function draw(now: number, context: CanvasRenderingContext2D) {
  context.setTransform(DPR, 0, 0, DPR, 0, 0)
  // trailing fade
  const trailAlpha = state.value === 'idle' ? 0.18 : 0.3
  context.fillStyle = `rgba(5,7,13,${trailAlpha})`
  context.fillRect(0, 0, W, H)

  // background twinkle stars
  context.save()
  bgStars.forEach((s) => {
    const tw = 0.5 + 0.5 * Math.sin(now * 0.001 * s.speed + s.phase)
    context.globalAlpha = 0.15 + tw * 0.35
    context.fillStyle = '#cdd6f0'
    context.beginPath()
    context.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2)
    context.fill()
  })
  context.restore()

  context.globalCompositeOperation = 'lighter'

  if (state.value === 'done' || state.value === 'bloom') {
    // pulsing 4-point beacon star
    const pulse = 0.85 + 0.15 * Math.sin(now * 0.0025)
    const growth = state.value === 'bloom'
      ? easeOutCubic(Math.min(1, (now - stateStart) / durations.bloom))
      : 1
    const baseOuterR = 20
    const outerR = baseOuterR * pulse * growth
    const innerR = outerR * 0.32

    // soft ambient glow behind the star, kept tight so it doesn't wash out
    // the points
    const glowR = outerR * 1.6
    const grad = context.createRadialGradient(finalCenter.x, finalCenter.y, 0, finalCenter.x, finalCenter.y, glowR)
    grad.addColorStop(0, `rgba(255,243,206,${0.35 * growth})`)
    grad.addColorStop(0.5, `rgba(255,210,122,${0.14 * growth})`)
    grad.addColorStop(1, 'rgba(255,210,122,0)')
    context.fillStyle = grad
    context.beginPath()
    context.arc(finalCenter.x, finalCenter.y, glowR, 0, Math.PI * 2)
    context.fill()

    // the star itself, drawn sharp on top of the glow
    const pts = starVertices(finalCenter.x, finalCenter.y, outerR, innerR, 4)
    context.beginPath()
    pts.forEach((p, i) => {
      if (i === 0) context.moveTo(p.x, p.y)
      else context.lineTo(p.x, p.y)
    })
    context.closePath()
    context.fillStyle = `rgba(255,250,235,${(0.9 + pulse * 0.1) * growth})`
    context.fill()
    context.strokeStyle = `rgba(255,255,250,${0.9 * growth})`
    context.lineWidth = 0.6
    context.stroke()

    // a bright core point, visible even at growth 0 so there's no gap
    // before the star appears
    context.fillStyle = `rgba(255,253,245,${lerp(1, 0.9 + pulse * 0.1, growth)})`
    context.beginPath()
    context.arc(finalCenter.x, finalCenter.y, lerp(1.4, 0, growth), 0, Math.PI * 2)
    context.fill()
  } else {
    const scaleBoost = state.value === 'recede'
      ? lerp(1, 3.2, easeInCubic(Math.min(1, (now - stateStart) / durations.recede)))
      : 1
    fireflies.forEach((f) => {
      const flick = 0.55 + 0.45 * Math.sin(now * f.flickerSpeed + f.flickerPhase)
      // fireflies that are actively fleeing flare up, so the dodge reads as
      // a startle rather than a silent reposition
      const agitate = Math.min(1, Math.hypot(f.fleeVx, f.fleeVy) * 0.22)
      const r = f.size * (0.8 + flick * 0.6) * (1 + agitate * 0.35) * (state.value === 'recede' ? scaleBoost * 0.5 + 0.5 : 1)
      const alpha = Math.min(1, 0.35 + flick * 0.55 + agitate * 0.3)
      const grad = context.createRadialGradient(f.x, f.y, 0, f.x, f.y, r * 3)
      grad.addColorStop(0, `rgba(255,235,190,${alpha})`)
      grad.addColorStop(0.4, `rgba(255,210,122,${alpha * 0.45})`)
      grad.addColorStop(1, 'rgba(255,210,122,0)')
      context.fillStyle = grad
      context.beginPath()
      context.arc(f.x, f.y, r * 3, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = `rgba(255,250,230,${Math.min(1, alpha + 0.2)})`
      context.beginPath()
      context.arc(f.x, f.y, r, 0, Math.PI * 2)
      context.fill()
    })
  }
  context.globalCompositeOperation = 'source-over'
}

// ---------- loop ----------
function loop(now: number) {
  rafId = 0
  if (!inView || document.hidden) return

  switch (state.value) {
    case 'idle':
      // flee runs first so wanderStep's edge wrap catches anything the
      // cursor shoved off-screen
      fireflies.forEach((f) => {
        fleeStep(f)
        wanderStep(f)
      })
      break
    case 'swarm':
      updateSwarm(now)
      break
    case 'form':
      updateForm(now)
      break
    case 'recede':
      updateRecede(now)
      break
    case 'bloom':
      updateBloom(now)
      break
    case 'done':
      break
  }

  if (ctx) draw(now, ctx)
  rafId = requestAnimationFrame(loop)
}

function ensureLoop() {
  if (rafId === 0 && inView && !document.hidden) {
    rafId = requestAnimationFrame(loop)
  }
}

// ---------- setup ----------
function resize() {
  const el = sectionEl.value
  const canvas = canvasEl.value
  if (!el || !canvas) return
  DPR = Math.min(window.devicePixelRatio || 1, 2)
  W = el.clientWidth
  H = el.clientHeight
  canvas.width = Math.round(W * DPR)
  canvas.height = Math.round(H * DPR)
  ctx?.setTransform(DPR, 0, 0, DPR, 0, 0)
}

function activate() {
  if (state.value === 'idle') {
    goState('swarm', performance.now())
  }
}

// ---------- mouse-flee ----------
// Desktop mice only (pointerType 'mouse'): touch pointers would otherwise
// shove fireflies around under the user's finger while they're trying to
// read or tap the scene, and the flee is a hover delight, not a tap one.
function onPointerMove(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || !sectionEl.value) return
  const rect = sectionEl.value.getBoundingClientRect()
  pointerX = e.clientX - rect.left
  pointerY = e.clientY - rect.top
  pointerActive = true
}

function onPointerLeave() {
  pointerActive = false
}

function onVisibilityChange() {
  ensureLoop()
}

onMounted(() => {
  ctx = canvasEl.value?.getContext('2d') ?? null
  if (!ctx) return

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    durations = { swarm: 1, form: 700, recede: 900, bloom: 300 }
  }

  buildBgStars()
  resize()
  buildFireflies()
  stateStart = performance.now()

  resizeObserver = new ResizeObserver(() => {
    resize()
    if (state.value === 'idle') buildFireflies()
  })
  if (sectionEl.value) resizeObserver.observe(sectionEl.value)

  intersectionObserver = new IntersectionObserver((entries) => {
    inView = entries.some(entry => entry.isIntersecting)
    ensureLoop()
  })
  if (sectionEl.value) intersectionObserver.observe(sectionEl.value)

  document.addEventListener('visibilitychange', onVisibilityChange)
  sectionEl.value?.addEventListener('pointermove', onPointerMove)
  sectionEl.value?.addEventListener('pointerleave', onPointerLeave)
  ensureLoop()
})

onBeforeUnmount(() => {
  if (rafId !== 0) cancelAnimationFrame(rafId)
  rafId = 0
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  sectionEl.value?.removeEventListener('pointermove', onPointerMove)
  sectionEl.value?.removeEventListener('pointerleave', onPointerLeave)
})
</script>

<template>
  <section
    ref="sectionEl"
    class="beacon-scene relative isolate h-[72vh] max-h-[46rem] min-h-[26rem] w-full overflow-hidden border-y border-rule select-none lg:h-[93.6vh] lg:max-h-[59.8rem] lg:min-h-[33.8rem]"
  >
    <canvas
      ref="canvasEl"
      class="absolute inset-0 block h-full w-full"
      aria-hidden="true"
    />

    <div
      class="beacon-scene-vignette pointer-events-none absolute inset-0"
      aria-hidden="true"
    />

    <img
      src="/img/bushes-fg.webp"
      alt=""
      draggable="false"
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 h-auto max-h-[45vh] w-full object-cover object-bottom"
    >

    <!--
      The payoff line: fades in once the sequence reaches 'done' and stays
      up, because a finished scene is terminal (clicking it again does
      nothing). It is centered on the section's width; at sm and up it sits
      at the star's height — the same 18% the canvas uses for finalCenter —
      so text and star stay vertically aligned through any resize. Below sm
      a screen-centered line at the star's height would collide with the
      star (the French sentence is ~275px wide but phones only have ~210px
      of clear space beside it), so there the line drops 6rem below the
      star's row instead. The {lineBreak} slot after the opening word
      carries a <wbr> soft break plus a <br> hidden at the sm breakpoint
      and up, so phones wrap after "Together," instead of orphaning the
      last word.
    -->
    <i18n-t
      keypath="home.beaconScene.finishMessage"
      tag="p"
      class="beacon-scene-message pointer-events-none absolute left-1/2 top-[calc(18%_+_6rem)] w-max max-w-[90vw] text-center text-lg leading-snug font-semibold tracking-[-0.02em] transition-opacity delay-150 duration-1000 sm:top-[18%] sm:text-xl lg:text-2xl"
      :class="state === 'done' ? 'opacity-100' : 'opacity-0'"
      :style="{ transform: 'translate(-50%, -50%)' }"
    >
      <template #lineBreak>
        <wbr><br class="sm:hidden">
      </template>
    </i18n-t>

    <!--
      The whole scene is the control: a transparent full-bleed button replaces
      the standalone demo's visible "Ignite the Beacon" button. It plays the
      sequence once and then locks, so a finished run (and its payoff line)
      can't be swept away by a replay.
    -->
    <button
      type="button"
      class="absolute inset-0 h-full w-full appearance-none border-0 bg-transparent p-0"
      :class="isInteractive ? 'cursor-pointer' : 'cursor-default'"
      :disabled="!isInteractive"
      :aria-label="t('home.beaconScene.playLabel')"
      @click="activate"
    />
  </section>
</template>

<style scoped>
.beacon-scene {
  background: radial-gradient(ellipse at 50% 30%, #0c1220, #05070d 70%);
}

.beacon-scene-vignette {
  background: radial-gradient(ellipse at 50% 45%, transparent 40%, rgba(0, 0, 0, 0.55) 100%);
}

.beacon-scene button:focus-visible {
  outline: 2px solid #74e0ff;
  outline-offset: -6px;
}

/* warm halo matching the star's glow, plus a dark base so the line stays
   legible over the vignette and any bright firefly behind it */
.beacon-scene-message {
  text-shadow:
    0 1px 10px rgba(5, 7, 13, 0.65),
    0 0 26px rgba(255, 210, 122, 0.35);
}
</style>
