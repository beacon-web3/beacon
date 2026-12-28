// Beacon hero scene: a dark, foggy, velvet night over a grass field. Fireflies
// blink and fly like real ones and flee the cursor. When the sequence plays,
// swarms are born one at a time from pairs, wander and grow, court each other
// and merge until one is left at the logo's star, where it forms the beacon.
// The beacon's light then writes the logo's B (see logo-writer.ts).
//
// Everything is procedural canvas 2D. Fog is a coarse real-time air
// simulation that the cursor and the swarms stir.

import { createLogoWriter, LOGO } from './logo-writer'
import { TAU, clamp, damp, easeOut, lerp, mulberry32, rand, smooth, type Point } from './math'

export type SceneMode = 'idle' | 'playing' | 'done'

export interface BeaconSceneOptions {
  scene: HTMLElement
  canvas: HTMLCanvasElement
  logo: SVGSVGElement
  // seconds of quiet field before the sequence starts by itself; null: never
  autoStartDelay?: number | null
  // show the finished scene immediately
  reducedMotion?: boolean
  // `animated`: on 'done', whether the ending (the B being written, then the
  // name) is still playing out, rather than shown at once (scrolled away,
  // reduced motion)
  onModeChange?: (mode: SceneMode, animated: boolean) => void
  // the brand name under the logo, revealed by the logo writer
  name?: HTMLElement | null
}

export interface BeaconSceneHandle {
  start: () => void
  destroy: () => void
}

// ---- tuning ---------------------------------------------------------------
const HORIZON = 0.63
// Seconds at 1× speed. Births, merges and the beacon are event-driven; these
// are the pacing knobs.
const SEQ = {
  swarms: 5, // swarms born (one fewer on small screens)
  firstBirth: 0.2, // the first pair meets
  birthGap: 0.8, // delay between births
  matureAge: 1.9, // a swarm must be this old before it courts another
  courtFrom: 2.6, // no courtship before this
  mergeGap: 0.4, // minimum delay between courtships starting
  lastCall: 6, // after this, every loner is drawn into a swarm
  riseStart: 3, // the dance starts drifting toward the beacon's spot
  riseEnd: 9, // ...and is centred on it from here on
  deadline: 18, // form the beacon by now, no matter what
  formDur: 0.9, // the cloud stretches into the four rays
  collapseDur: 0.45, // the star spirals inward to a point
  bloomDur: 0.75 // the point ignites into the beacon
}
const PERCHED_FRACTION = 0.14
const REKINDLE_FRACTION = 0.5 // fireflies that return to the field afterwards
const MAX_PLAY_MS = 45000 // safety valve

type Phase = 'idle' | 'gather' | 'form' | 'collapse' | 'bloom' | 'write' | 'done'
type TimedPhase = 'form' | 'collapse' | 'bloom' | 'write' | 'done'
const ORDER: Phase[] = ['gather', 'form', 'collapse', 'bloom', 'write', 'done']

interface Mover {
  x: number
  y: number
  vx: number
  vy: number
}

interface Firefly extends Mover {
  fx: number
  fy: number
  z: number
  size: number
  heading: number
  speed: number
  n1f: number
  n1p: number
  n2f: number
  n2p: number
  hovF: number
  hovP: number
  bobF: number
  // flash pattern: each firefly has its own rhythm
  basePeriod: number
  period: number
  phase: number
  flashT: number
  rise: number
  decay: number
  dbl: boolean
  gap: number
  peak: number
  perched: boolean
  respondIn: number
  // sequence
  joined: boolean
  swarm: Swarm | null
  joinT: number
  eng: number
  rho: number
  q1: number
  q2: number
  q3: number
  q4: number
  lx: number
  ly: number
  lvx: number
  lvy: number
  tlx: number
  tly: number
  dsF: number
  su: number
  sv: number
  sx: number
  sy: number
  // drawing
  persp: number
  ds: number
  bright: number
  hue: number
  vis: number
  visDelay: number
}

interface Swarm extends Mover {
  heading: number
  seed: number
  spin: number
  born: number
  settleAt: number
  nextRecruit: number
  n: number
  absorbed: boolean
  parent: Swarm | null
  court: Court | null
  cnt: number
  cc: number
  ss: number
  sx: number
  sy: number
  sw: number
  bsum: number
  hsum: number
  psi: number
  lx: number
  ly: number
}

interface Court extends Mover {
  a: Swarm
  b: Swarm
  stage: 'approach' | 'whirl'
  t0: number
  u: number
  s0: number
  th: number
  T: number
  om0: number
  dir: number
}

interface Blade {
  x: number
  y: number
  h: number
  w: number
  lean: number
  flex: number
  p: number
  stalk: boolean
  push: number
  tx: number
  ty: number
}

interface GrassRow {
  blades: Blade[]
  fill: CanvasGradient
}

interface Light {
  x: number
  y: number
  r: number
  a: number
  gold: number
}

interface AirMover extends Mover {
  r: number
}

function ctx2d(c: HTMLCanvasElement) {
  const g = c.getContext('2d')
  if (!g) throw new Error('Canvas 2D is not available')
  return g
}

function makeSprite(size: number, stops: [number, string][]) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = ctx2d(c)
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [o, col] of stops) gr.addColorStop(o, col)
  g.fillStyle = gr
  g.fillRect(0, 0, size, size)
  return c
}

const FOG_RGB = [98, 82, 130] as const
const FOG_HI = [128, 112, 162] as const // dense fog catches a little more moonlight
const LIT_K = 0.5 // the lit-fog buffer renders at half resolution — it is all soft
const FOG_TS = 256 // fog texture tile (texels); a power of two, so wrapping is a mask
const FOG_PERIOD = 8 // s, how long a stirred patch takes to mix back into the rest
const FOG_WIND = 7 // px/s at S = 1, the slow drift of the fog body
const FOG_WIND_GROUND = 13 // px/s, the ground fog rolls a little faster

// Periodic gradient noise: the lattice wraps every `period` cells, so the
// fractal sums below tile seamlessly (seeded, so every visit looks the same).
function makeNoise(seed: number) {
  const r = mulberry32(seed)
  const perm = new Uint8Array(512)
  const gx = new Float32Array(256)
  const gy = new Float32Array(256)
  for (let i = 0; i < 256; i++) {
    perm[i] = i
    const a = r() * TAU
    gx[i] = Math.cos(a)
    gy[i] = Math.sin(a)
  }
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0
    const tmp = perm[i]!
    perm[i] = perm[j]!
    perm[j] = tmp
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i]!
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const grad = (X: number, Y: number, x: number, y: number) => {
    const h = perm[perm[X]! + Y]!
    return gx[h]! * x + gy[h]! * y
  }
  return (x: number, y: number, period: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const X0 = ((xi % period) + period) % period
    const Y0 = ((yi % period) + period) % period
    const X1 = (X0 + 1) % period
    const Y1 = (Y0 + 1) % period
    const u = fade(xf)
    const v = fade(yf)
    const x1 = lerp(grad(X0, Y0, xf, yf), grad(X1, Y0, xf - 1, yf), u)
    const x2 = lerp(grad(X0, Y1, xf, yf - 1), grad(X1, Y1, xf - 1, yf - 1), u)
    return lerp(x1, x2, v)
  }
}

// A seamless tile of domain-warped fractal noise — billowing, tendrilled
// structure with no edges of its own. Values are rank-normalised to an even
// 0..1 spread, so a density threshold reads directly as fog coverage.
function makeFogTexture(seed: number) {
  const noise = makeNoise(seed)
  const base = 4
  const fbm = (x: number, y: number, octaves: number) => {
    let v = 0
    let amp = 0.5
    let f = 1
    for (let o = 0; o < octaves; o++) {
      v += amp * noise(x * f, y * f, base * f)
      f *= 2
      amp *= 0.46
    }
    return v
  }
  const n = FOG_TS * FOG_TS
  const raw = new Float32Array(n)
  for (let y = 0; y < FOG_TS; y++) {
    for (let x = 0; x < FOG_TS; x++) {
      const u = (x / FOG_TS) * base
      const v = (y / FOG_TS) * base
      const qx = fbm(u, v, 4)
      const qy = fbm(u + 2.3, v + 1.1, 4)
      raw[y * FOG_TS + x] = fbm(u + 0.8 * qx, v + 0.8 * qy, 5)
    }
  }
  const sorted = raw.slice().sort()
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const val = raw[i]!
    let lo = 0
    let hi = n - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sorted[mid]! < val) lo = mid + 1
      else hi = mid
    }
    out[i] = lo / (n - 1)
  }
  return out
}

// bilinear, wrapping sample of a fog texture at texel coordinates
function texAt(T: Float32Array, x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const x0 = xi & (FOG_TS - 1)
  const x1 = (xi + 1) & (FOG_TS - 1)
  const y0 = (yi & (FOG_TS - 1)) * FOG_TS
  const y1 = ((yi + 1) & (FOG_TS - 1)) * FOG_TS
  const a = T[y0 + x0]!
  const b = T[y0 + x1]!
  const c = T[y1 + x0]!
  const d = T[y1 + x1]!
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy
}

// ---- motion primitives ------------------------------------------------------
function steerVel(o: Mover, tvx: number, tvy: number, acc: number, dt: number) {
  let ax = tvx - o.vx
  let ay = tvy - o.vy
  const m = Math.hypot(ax, ay)
  const lim = acc * dt
  if (m > lim) {
    ax *= lim / m
    ay *= lim / m
  }
  o.vx += ax
  o.vy += ay
}

// Exact critically-damped spring step: stable for any dt, never overshoots,
// and keeps the incoming velocity so approaches curve naturally.
function spring(o: Mover, tx: number, ty: number, w: number, dt: number) {
  const ex = o.x - tx
  const ey = o.y - ty
  const k = Math.exp(-w * dt)
  const jx = o.vx + w * ex
  const jy = o.vy + w * ey
  o.x = tx + (ex + jx * dt) * k
  o.y = ty + (ey + jy * dt) * k
  o.vx = (o.vx - w * jx * dt) * k
  o.vy = (o.vy - w * jy * dt) * k
}

// ---- flash model ------------------------------------------------------------
function pulse(t: number, rise: number, decay: number) {
  if (t < 0) return 0
  if (t < rise) {
    const u = t / rise
    return u * u * (3 - 2 * u)
  }
  const v = (t - rise) / decay
  return v > 4 ? 0 : Math.exp(-v * v)
}

function envelope(f: Firefly) {
  let e = pulse(f.flashT, f.rise, f.decay)
  if (f.dbl) e = Math.max(e, 0.85 * pulse(f.flashT - f.gap, f.rise, f.decay))
  return e * f.peak
}

function trigger(f: Firefly) {
  f.flashT = 0
}

// Kuramoto-style coupling: each firefly nudges its rhythm toward its group's
// mean phase, which is how real synchronous fireflies lock together.
function syncFlash(f: Firefly, psi: number, K: number, period: number, offset: number, dt: number) {
  f.flashT += dt
  let d = psi + offset - f.phase
  d -= Math.round(d)
  f.phase += dt * (1 / f.period + (K * Math.sin(TAU * d)) / TAU)
  f.period = lerp(f.period, period, damp(1.4, dt))
  if (f.phase >= 1) {
    f.phase -= 1
    trigger(f)
  } else if (f.phase < 0) {
    f.phase += 1
  }
}

function noiseX(f: Firefly, t: number) {
  return Math.sin(t * f.q1 + f.n1p) + 0.6 * Math.sin(t * f.q2 + f.n2p * 1.3)
}

function noiseY(f: Firefly, t: number) {
  return Math.cos(t * f.q3 + f.n2p) + 0.6 * Math.cos(t * f.q4 + f.n1p * 0.7)
}

const rootOf = (s: Swarm) => {
  let r = s
  while (r.absorbed && r.parent) r = r.parent
  return r
}

export function createBeaconScene(options: BeaconSceneOptions): BeaconSceneHandle {
  const { scene: sceneEl, canvas, logo: logoEl } = options
  const autoStartDelay = options.autoStartDelay === undefined ? 1.2 : options.autoStartDelay
  const reducedMotion = options.reducedMotion ?? false
  const ctx = ctx2d(canvas)
  const listeners = new AbortController()
  const signal = listeners.signal

  // Real firefly light (Photinus) is a yellow-green ~560nm; the beacon is
  // Beacon's warm gold. Fireflies shift from one to the other as they unite.
  const SPR = {
    haloGreen: makeSprite(128, [[0, 'rgba(246,255,214,1)'], [0.1, 'rgba(214,255,122,0.62)'], [0.32, 'rgba(176,236,96,0.16)'], [0.62, 'rgba(150,220,80,0.04)'], [1, 'rgba(150,220,80,0)']]),
    haloGold: makeSprite(128, [[0, 'rgba(255,248,226,1)'], [0.1, 'rgba(255,214,130,0.62)'], [0.32, 'rgba(255,184,92,0.16)'], [0.62, 'rgba(255,170,80,0.04)'], [1, 'rgba(255,170,80,0)']]),
    core: makeSprite(32, [[0, 'rgba(255,255,248,1)'], [0.4, 'rgba(250,255,215,0.85)'], [1, 'rgba(240,255,200,0)']]),
    pool: makeSprite(128, [[0, 'rgba(190,235,130,0.55)'], [0.45, 'rgba(150,205,105,0.14)'], [1, 'rgba(130,190,95,0)']]),
    poolGold: makeSprite(128, [[0, 'rgba(255,215,140,0.55)'], [0.45, 'rgba(255,190,110,0.14)'], [1, 'rgba(255,170,90,0)']]),
    starGlow: makeSprite(256, [[0, 'rgba(255,250,232,1)'], [0.06, 'rgba(255,236,190,0.75)'], [0.2, 'rgba(255,206,122,0.25)'], [0.5, 'rgba(255,190,100,0.06)'], [1, 'rgba(255,180,90,0)']])
  }
  const FOG_A = makeFogTexture(31)
  const FOG_B = makeFogTexture(47)

  // ---- state ------------------------------------------------------------------
  let W = 0
  let H = 0
  let DPR = 1
  let S = 1
  let horizonY = 0
  let mode: SceneMode = 'idle'
  let phase: Phase = 'idle'
  let seqT = 0 // sequence clock (s)
  let clock = 0 // ambient clock (s)
  let fireflies: Firefly[] = []
  let beaconGrowth = 0
  let playStartedAt = 0
  let idleT = 0
  let destroyed = false
  const pointer = { active: false, x: 0, y: 0, sx: 0, sy: 0, vx: 0, vy: 0, t: 0 }
  // phase start times, filled in once the last swarm has settled
  const TL: Record<TimedPhase, number> = { form: 1e9, collapse: 1e9, bloom: 1e9, write: 1e9, done: 1e9 }

  const bg = document.createElement('canvas')
  const bgx = ctx2d(bg)
  const fogBack = document.createElement('canvas')
  const fogBackX = ctx2d(fogBack)
  const fogFront = document.createElement('canvas')
  const fogFrontX = ctx2d(fogFront)
  // half-resolution buffer for fog lit by the swarms and the beacon
  const lit = document.createElement('canvas')
  const litx = ctx2d(lit)
  // the fog is computed per pixel into these low-resolution buffers
  let FK = 0.25
  let FW = 1
  let FH = 1
  let fogBackImg = new ImageData(1, 1)
  let fogFrontImg = new ImageData(1, 1)
  let fogBackPx = new Uint32Array(fogBackImg.data.buffer)
  let fogFrontPx = new Uint32Array(fogFrontImg.data.buffer)
  const fogCycle = [0, 0]
  let grassRows: GrassRow[] = []
  let turf: CanvasGradient | null = null

  // the beacon sits on the logo's star
  const beaconAt = { x: 0, y: 0, r: 20, k: 0.19 }
  function measureLogo() {
    const s = sceneEl.getBoundingClientRect()
    const r = logoEl.getBoundingClientRect()
    const k = r.height / LOGO.vh || 0.19
    beaconAt.x = r.left - s.left + (LOGO.sx - LOGO.vx) * k
    beaconAt.y = r.top - s.top + (LOGO.sy - LOGO.vy) * k
    beaconAt.r = LOGO.ray * k
    beaconAt.k = k
  }
  const writer = createLogoWriter(logoEl, () => beaconAt.k, options.name ?? null)

  const beaconPos = (): Point => ({ x: beaconAt.x, y: beaconAt.y })
  const groundY = (z: number) => horizonY + (H - horizonY) * (0.06 + 0.88 * z) - H * 0.035 * z
  const flyH = (z: number) => H * (0.05 + 0.3 * z)
  const sizeScale = (z: number) => 0.35 + 0.9 * z

  function setMode(m: SceneMode, animated = false) {
    mode = m
    options.onModeChange?.(m, animated)
  }

  // =====================================================================
  // Background: a dark velvet night with no horizon line — the field simply
  // dissolves into the dark. Prerendered once per resize.
  // =====================================================================
  function buildBackground() {
    bg.width = Math.round(W * DPR)
    bg.height = Math.round(H * DPR)
    const g = bgx
    g.setTransform(DPR, 0, 0, DPR, 0, 0)
    const r = mulberry32(20261225)

    const sky = g.createLinearGradient(0, 0, 0, H)
    sky.addColorStop(0, '#060309')
    sky.addColorStop(0.3, '#0c0614')
    sky.addColorStop(0.55, '#140a20')
    sky.addColorStop(0.75, '#10081a')
    sky.addColorStop(1, '#040207')
    g.fillStyle = sky
    g.fillRect(0, 0, W, H)

    // velvet sheen: broad, soft light falloff like light grazing a fabric fold
    const sheen = (x: number, y: number, rad: number, rgba: string) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, rad)
      gr.addColorStop(0, rgba)
      gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr
      g.fillRect(0, 0, W, H)
    }
    sheen(W * 0.42, H * 0.52, Math.max(W, H) * 0.7, 'rgba(74,38,104,0.22)')
    sheen(W * 0.8, H * 0.3, Math.max(W, H) * 0.45, 'rgba(58,30,86,0.12)')

    // field: grass texture that fades in from nothing, so there is no edge
    let y = horizonY - H * 0.06
    while (y < H + 4) {
      const p = clamp((y - horizonY) / (H - horizonY), -0.2, 1)
      const pp = Math.max(0, p)
      const step = 1.2 + pp * pp * 9
      const hBlade = 1.2 + pp * pp * 22
      const spacing = 1.6 + pp * 7
      g.beginPath()
      for (let x = -4 + r() * spacing; x < W + 4; x += spacing * (0.6 + r() * 0.8)) {
        const hh = hBlade * (0.5 + r() * 0.7)
        const lean = (r() - 0.5) * hh * 0.6
        g.moveTo(x, y)
        g.quadraticCurveTo(x + lean * 0.3, y - hh * 0.6, x + lean, y - hh)
      }
      const light = 0.085 * smooth(-0.2, 0.45, p)
      g.strokeStyle = `rgba(${lerp(84, 44, pp) | 0},${lerp(62, 32, pp) | 0},${lerp(112, 62, pp) | 0},${light})`
      g.lineWidth = 0.5 + pp * 1.1
      g.stroke()
      y += step
    }

    // fine grain: gives the velvet its nap and dithers gradient banding
    const n = document.createElement('canvas')
    n.width = n.height = 128
    const nx = ctx2d(n)
    const img = nx.createImageData(128, 128)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (r() * 255) | 0
      img.data[i] = v
      img.data[i + 1] = v
      img.data[i + 2] = v
      img.data[i + 3] = (r() * 14) | 0
    }
    nx.putImageData(img, 0, 0)
    const grain = g.createPattern(n, 'repeat')
    if (grain) {
      g.fillStyle = grain
      g.fillRect(0, 0, W, H)
    }

    buildFog()
  }

  // =====================================================================
  // Fog: one continuous gas carried by a small real-time air simulation. The
  // cursor only stirs the air — the fog is pushed along, winds into eddies
  // behind it and slowly mixes back in. Nothing is ever cleared away.
  // =====================================================================
  // a coarse stable-fluids grid (advection + pressure projection), which is
  // what turns a straight push into a pair of curling eddies
  const AIR = {
    cs: 30,
    nx: 0,
    ny: 0,
    u: new Float32Array(0),
    v: new Float32Array(0),
    u0: new Float32Array(0),
    v0: new Float32Array(0),
    p: new Float32Array(0),
    div: new Float32Array(0),
    curl: new Float32Array(0),
    // the fog's flow map, in two phases (see updateFog)
    dax: new Float32Array(0),
    day: new Float32Array(0),
    dbx: new Float32Array(0),
    dby: new Float32Array(0),
    tx: new Float32Array(0),
    ty: new Float32Array(0)
  }
  const IX = (i: number, j: number) => i + j * AIR.nx
  let airMovers: AirMover[] = []

  function buildAir() {
    AIR.cs = clamp(Math.round(Math.min(W, H) / 26), 16, 40)
    AIR.nx = Math.ceil(W / AIR.cs) + 2
    AIR.ny = Math.ceil(H / AIR.cs) + 2
    const n = AIR.nx * AIR.ny
    AIR.u = new Float32Array(n)
    AIR.v = new Float32Array(n)
    AIR.u0 = new Float32Array(n)
    AIR.v0 = new Float32Array(n)
    AIR.p = new Float32Array(n)
    AIR.div = new Float32Array(n)
    AIR.curl = new Float32Array(n)
    AIR.dax = new Float32Array(n)
    AIR.day = new Float32Array(n)
    AIR.dbx = new Float32Array(n)
    AIR.dby = new Float32Array(n)
    AIR.tx = new Float32Array(n)
    AIR.ty = new Float32Array(n)
  }

  function airSample(arr: Float32Array, x: number, y: number) {
    const gx = clamp(x / AIR.cs + 0.5, 0, AIR.nx - 1.001)
    const gy = clamp(y / AIR.cs + 0.5, 0, AIR.ny - 1.001)
    const i = gx | 0
    const j = gy | 0
    const fx = gx - i
    const fy = gy - j
    const a = arr[IX(i, j)]!
    const b = arr[IX(i + 1, j)]!
    const c = arr[IX(i, j + 1)]!
    const d = arr[IX(i + 1, j + 1)]!
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
  }

  // anything moving through the air drags it along: the cursor and the swarms
  function stir(sx0: number, sy0: number, x1: number, y1: number, vx: number, vy: number, rad: number, gain: number, dt: number) {
    const { nx, ny, cs, u, v } = AIR
    const r2 = rad * rad
    const seg = Math.hypot(x1 - sx0, y1 - sy0)
    const steps = Math.max(1, Math.ceil(seg / (cs * 0.5)))
    const k = (Math.min(1, dt * 7) * gain) / steps
    for (let s = 1; s <= steps; s++) {
      const px = lerp(sx0, x1, s / steps)
      const py = lerp(sy0, y1, s / steps)
      const i0 = Math.max(1, ((px - rad) / cs + 0.5) | 0)
      const i1 = Math.min(nx - 2, ((px + rad) / cs + 0.5) | 0)
      const j0 = Math.max(1, ((py - rad) / cs + 0.5) | 0)
      const j1 = Math.min(ny - 2, ((py + rad) / cs + 0.5) | 0)
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = (i - 0.5) * cs - px
          const dy = (j - 0.5) * cs - py
          const d2 = dx * dx + dy * dy
          if (d2 > r2) continue
          const w = Math.exp(-d2 / (r2 * 0.3)) * k
          const id = IX(i, j)
          u[id] = u[id]! + (vx - u[id]!) * w
          v[id] = v[id]! + (vy - v[id]!) * w
        }
      }
    }
  }

  function airStep(dt: number) {
    const { nx, ny, cs } = AIR
    if (pointer.active && Math.hypot(pointer.vx, pointer.vy) > 20) {
      stir(pointer.sx, pointer.sy, pointer.x, pointer.y, pointer.vx, pointer.vy, 2.2 * cs, 1, dt)
    }
    if (mode === 'playing') {
      for (const m of airMovers) stir(m.x, m.y, m.x, m.y, m.vx, m.vy, Math.max(1.5 * cs, m.r), 0.35, dt)
    }
    // advect the air by itself (semi-Lagrangian); eddies drift off on the breeze
    const wind = FOG_WIND * S
    let u = AIR.u
    let v = AIR.v
    const u0 = AIR.u0
    const v0 = AIR.v0
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const id = IX(i, j)
        const x = (i - 0.5) * cs - (u[id]! + wind) * dt
        const y = (j - 0.5) * cs - v[id]! * dt
        u0[id] = airSample(u, x, y)
        v0[id] = airSample(v, x, y)
      }
    }
    AIR.u = u0
    AIR.v = v0
    AIR.u0 = u
    AIR.v0 = v
    u = AIR.u
    v = AIR.v
    // vorticity confinement keeps the eddies from smearing out too fast
    const curl = AIR.curl
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        curl[IX(i, j)] = (((v[IX(i + 1, j)]! - v[IX(i - 1, j)]!) - (u[IX(i, j + 1)]! - u[IX(i, j - 1)]!)) * 0.5) / cs
      }
    }
    const eps = 0.6 * cs
    for (let j = 2; j < ny - 2; j++) {
      for (let i = 2; i < nx - 2; i++) {
        const gx = (Math.abs(curl[IX(i + 1, j)]!) - Math.abs(curl[IX(i - 1, j)]!)) * 0.5
        const gy = (Math.abs(curl[IX(i, j + 1)]!) - Math.abs(curl[IX(i, j - 1)]!)) * 0.5
        const m = Math.hypot(gx, gy) + 1e-6
        const w = curl[IX(i, j)]!
        const id = IX(i, j)
        u[id] = u[id]! + (gy / m) * w * eps * dt
        v[id] = v[id]! - (gx / m) * w * eps * dt
      }
    }
    // pressure projection: air can't pile up, so it swirls around instead
    const { p, div } = AIR
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        div[IX(i, j)] = -0.5 * (u[IX(i + 1, j)]! - u[IX(i - 1, j)]! + v[IX(i, j + 1)]! - v[IX(i, j - 1)]!)
        p[IX(i, j)] = 0
      }
    }
    for (let it = 0; it < 14; it++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          p[IX(i, j)] = (div[IX(i, j)]! + p[IX(i - 1, j)]! + p[IX(i + 1, j)]! + p[IX(i, j - 1)]! + p[IX(i, j + 1)]!) / 4
        }
      }
    }
    const decay = Math.exp(-0.9 * dt)
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const id = IX(i, j)
        u[id] = (u[id]! - 0.5 * (p[IX(i + 1, j)]! - p[IX(i - 1, j)]!)) * decay
        v[id] = (v[id]! - 0.5 * (p[IX(i, j + 1)]! - p[IX(i, j - 1)]!)) * decay
      }
    }
    // closed edges
    for (let i = 0; i < nx; i++) {
      u[IX(i, 0)] = 0
      v[IX(i, 0)] = 0
      u[IX(i, ny - 1)] = 0
      v[IX(i, ny - 1)] = 0
    }
    for (let j = 0; j < ny; j++) {
      u[IX(0, j)] = 0
      v[IX(0, j)] = 0
      u[IX(nx - 1, j)] = 0
      v[IX(nx - 1, j)] = 0
    }
    // carry the fog's flow map along with the air: each cell remembers how far
    // the moving air has pushed the fog that is now there
    const lim = 2.5 * cs
    const { tx, ty } = AIR
    for (const [dx, dy] of [[AIR.dax, AIR.day], [AIR.dbx, AIR.dby]] as const) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const id = IX(i, j)
          const x = (i - 0.5) * cs - (u[id]! + wind) * dt
          const y = (j - 0.5) * cs - v[id]! * dt
          let ex = airSample(dx, x, y) + u[id]! * dt
          let ey = airSample(dy, x, y) + v[id]! * dt
          const m = Math.hypot(ex, ey)
          if (m > lim) {
            ex *= lim / m
            ey *= lim / m
          }
          tx[id] = ex
          ty[id] = ey
        }
      }
      dx.set(tx)
      dy.set(ty)
    }
  }

  function buildFog() {
    // about 90k fog pixels whatever the screen; the gas is soft, so upscaling
    // it costs nothing visible
    FK = clamp(Math.sqrt(90000 / Math.max(1, W * H)), 0.18, 0.4)
    FW = Math.max(1, Math.round(W * FK))
    FH = Math.max(1, Math.round(H * FK))
    for (const c of [fogBack, fogFront]) {
      c.width = FW
      c.height = FH
    }
    lit.width = Math.max(1, Math.round(W * LIT_K))
    lit.height = Math.max(1, Math.round(H * LIT_K))
    fogBackImg = new ImageData(FW, FH)
    fogFrontImg = new ImageData(FW, FH)
    fogBackPx = new Uint32Array(fogBackImg.data.buffer)
    fogFrontPx = new Uint32Array(fogFrontImg.data.buffer)
    buildAir()
  }

  function updateFog(t: number, dt: number) {
    airStep(Math.min(dt, 1 / 30))
    pointer.sx = pointer.x
    pointer.sy = pointer.y
    const pk = Math.exp(-6 * dt)
    pointer.vx *= pk
    pointer.vy *= pk

    // Flow-map phases: each one accumulates the air's push from zero and is
    // reset in turn while its weight is zero. Crossfading them means a stirred
    // patch dissolves back into the fog — it mixes, it never springs back.
    const ph = t / FOG_PERIOD
    const ca = Math.floor(ph)
    const cb = Math.floor(ph + 0.5)
    if (ca !== fogCycle[0]) {
      AIR.dax.fill(0)
      AIR.day.fill(0)
      fogCycle[0] = ca
    }
    if (cb !== fogCycle[1]) {
      AIR.dbx.fill(0)
      AIR.dby.fill(0)
      fogCycle[1] = cb
    }
    renderFog(t, 1 - Math.abs(1 - 2 * (ph - ca)))
  }

  // Fog as one continuous gas: every pixel samples a domain-warped noise field
  // whose warp drifts through it, so the billows slowly churn and change, then
  // looks up where the air has carried it. There are no pieces with outlines.
  function renderFog(t: number, wa: number) {
    const wb = 1 - wa
    const { cs, nx, ny, dax, day, dbx, dby } = AIR
    const inv = 1 / FK
    // the fog body: wide, flat billows
    const kx = FOG_TS / (1500 * S)
    const ky = FOG_TS / (560 * S)
    const sb = FOG_WIND * S * t
    // the ground fog: thinner, more stretched layers
    const kgx = FOG_TS / (1150 * S)
    const kgy = FOG_TS / (300 * S)
    const sg = FOG_WIND_GROUND * S * t
    // the warp field slides through the body at its own pace: that is the churn
    const evo = t * 1.1

    const body = (qx: number, qy: number) => {
      const u = (qx - sb) * kx
      const v = qy * ky
      const m = texAt(FOG_B, u * 0.7 + evo, v * 0.7 - evo * 0.4)
      const n = texAt(FOG_A, u + (m - 0.5) * 38, v + (m - 0.5) * 14)
      // broad banks and thin, clearer stretches between them
      const bank = texAt(FOG_B, (qx - sb * 0.6) * kx * 0.28 + 97, qy * ky * 0.28 + 41)
      const s = clamp((n * 0.65 + m * 0.35 - 0.12) / 0.8, 0, 1)
      return s * s * (3 - 2 * s) * (0.35 + 0.65 * bank)
    }
    const ground = (qx: number, qy: number) => {
      const u = (qx - sg) * kgx
      const v = qy * kgy
      const m = texAt(FOG_A, u * 0.6 - evo * 1.4, v * 0.6 + 13)
      const n = texAt(FOG_B, u + (m - 0.5) * 42 + 61, v + (m - 0.5) * 10)
      const s = clamp((n * 0.65 + m * 0.35 - 0.15) / 0.75, 0, 1)
      return s * s * (3 - 2 * s)
    }
    const mixCs = 1 / cs

    const [r0, g0, b0] = FOG_RGB
    const [r1, g1, b1] = FOG_HI
    const back = fogBackPx
    const front = fogFrontPx
    for (let py = 0; py < FH; py++) {
      const y = (py + 0.5) * inv
      const yn = y / H
      // the fog thickens toward the field; the ground fog hugs it
      const pb = 0.3 + 0.7 * smooth(0.04, 0.75, yn)
      const pg = smooth(0.52, 0.86, yn) * (1 - 0.35 * smooth(0.94, 1, yn))
      const gy = clamp(y / cs + 0.5, 0, ny - 1.001)
      const j = gy | 0
      const fy = gy - j
      const row = py * FW
      for (let px = 0; px < FW; px++) {
        const x = (px + 0.5) * inv
        const gx = clamp(x / cs + 0.5, 0, nx - 1.001)
        const i = gx | 0
        const fx = gx - i
        const i00 = i + j * nx
        const i01 = i00 + nx
        const w00 = (1 - fx) * (1 - fy)
        const w10 = fx * (1 - fy)
        const w01 = (1 - fx) * fy
        const w11 = fx * fy
        const ax = dax[i00]! * w00 + dax[i00 + 1]! * w10 + dax[i01]! * w01 + dax[i01 + 1]! * w11
        const ay = day[i00]! * w00 + day[i00 + 1]! * w10 + day[i01]! * w01 + day[i01 + 1]! * w11
        const bx = dbx[i00]! * w00 + dbx[i00 + 1]! * w10 + dbx[i01]! * w01 + dbx[i01 + 1]! * w11
        const by = dby[i00]! * w00 + dby[i00 + 1]! * w10 + dby[i01]! * w01 + dby[i01 + 1]! * w11
        // still air (the phases agree): one lookup; stirred air: blend both
        const split = (ax - bx) * (ax - bx) + (ay - by) * (ay - by) > 2.25
        const dx = wa * ax + wb * bx
        const dy = wa * ay + wb * by

        // turbulence mixes the gas: where the air has churned it, the billows
        // blur into an even haze (the fog is evened out, never cleared)
        const mix = 0.55 * smooth(0.25, 2.2, Math.hypot(dx, dy) * mixCs)
        let db = split ? wa * body(x - ax, y - ay) + wb * body(x - bx, y - by) : body(x - dx, y - dy)
        db += (0.4 - db) * mix
        const a = pb * (0.08 + 0.34 * db)
        const k = db * 0.6
        back[row + px] = (((a * 255 + 0.5) | 0) << 24)
          | (((b0 + (b1 - b0) * k) | 0) << 16)
          | (((g0 + (g1 - g0) * k) | 0) << 8)
          | ((r0 + (r1 - r0) * k) | 0)

        if (pg < 0.004) {
          front[row + px] = 0
          continue
        }
        let dg = split ? wa * ground(x - ax, y - ay) + wb * ground(x - bx, y - by) : ground(x - dx, y - dy)
        dg += (0.45 - dg) * mix
        const ag = pg * (0.05 + 0.38 * dg)
        front[row + px] = (((ag * 255 + 0.5) | 0) << 24) | (b0 << 16) | (g0 << 8) | r0
      }
    }
    fogBackX.putImageData(fogBackImg, 0, 0)
    fogFrontX.putImageData(fogFrontImg, 0, 0)
  }

  // =====================================================================
  // Foreground grass (animated, drawn over the fireflies for depth)
  // =====================================================================
  function buildGrass() {
    const r = mulberry32(777)
    // On phones the field would otherwise be short, sparse hairlines: take the
    // grass height from the screen height, and make blades wider and denser.
    // Desktop (narrow = 0) is unchanged, and phones still draw far fewer blades.
    const narrow = 1 - smooth(420, 1000, W)
    const hu = Math.min(H, 1000, Math.max(W * 1.1, H * 0.6))
    const wk = 1 + 0.7 * narrow
    const dk = 1 - 0.32 * narrow
    const defs = [
      { density: 3.0, by: [0.955, 1.0], h: [0.045, 0.1], w: [1.2, 2.6], color: '#0b0614', tip: '#2a1c42', stalks: 0 },
      { density: 4.2, by: [0.975, 1.01], h: [0.06, 0.14], w: [1.6, 3.2], color: '#07040e', tip: '#1b1230', stalks: 0.02 },
      { density: 6.5, by: [0.99, 1.02], h: [0.08, 0.2], w: [2.0, 4.2], color: '#040209', tip: '#150e26', stalks: 0.05 }
    ] as const
    grassRows = defs.map((d) => {
      const blades: Blade[] = []
      const n = Math.round(W / (d.density * dk))
      for (let i = 0; i < n; i++) {
        const stalk = r() < d.stalks
        blades.push({
          x: r() * (W + 40) - 20,
          y: H * lerp(d.by[0], d.by[1], r()),
          h: hu * lerp(d.h[0], d.h[1], Math.pow(r(), 1.4)) * (stalk ? 1.35 : 1),
          w: (stalk ? 1.1 : lerp(d.w[0], d.w[1], r())) * wk,
          lean: (r() - 0.5) * 0.5,
          flex: 0.14 + r() * 0.22,
          p: r() * TAU,
          stalk,
          push: 0,
          tx: 0,
          ty: 0
        })
      }
      // blades are near-black at the base and catch faint skylight at the tips
      const tallest = blades.reduce((m, b) => Math.max(m, b.h), 0)
      const fill = ctx.createLinearGradient(0, H - tallest, 0, H)
      fill.addColorStop(0, d.tip)
      fill.addColorStop(0.55, d.color)
      fill.addColorStop(1, '#020104')
      return { blades, fill }
    })
    // dark turf at the roots, so the fog never shows through between the bases
    turf = ctx.createLinearGradient(0, H * 0.955, 0, H * 0.985)
    turf.addColorStop(0, 'rgba(4,2,9,0)')
    turf.addColorStop(1, '#040209')
  }

  function drawGrass(t: number, dt: number) {
    const gust = 0.55 + 0.45 * Math.sin(t * 0.21) * Math.sin(t * 0.57 + 1.0)
    const pr = 85 * S
    if (turf) {
      ctx.fillStyle = turf
      ctx.fillRect(0, H * 0.955, W, H * 0.045)
    }
    for (const row of grassRows) {
      ctx.beginPath()
      for (const b of row.blades) {
        const wave = Math.sin(t * 1.2 - b.x * 0.0042 + b.p * 0.3) * 0.7 + Math.sin(t * 2.6 + b.x * 0.013 + b.p) * 0.22
        // grass parts around the cursor
        let target = 0
        if (pointer.active && pointer.y > b.y - b.h - 30) {
          const dx = b.x - pointer.x
          if (Math.abs(dx) < pr) target = Math.sign(dx || 1) * Math.pow(1 - Math.abs(dx) / pr, 2) * 28 * S
        }
        b.push += (target - b.push) * damp(7, dt)
        const sway = (wave * gust + b.lean) * b.h * b.flex + b.push
        const tipX = b.x + sway
        const tipY = b.y - b.h * (1 - 0.15 * Math.min(1, Math.abs(sway) / b.h))
        const cx = b.x + sway * 0.3
        const cy = b.y - b.h * 0.58
        b.tx = tipX
        b.ty = tipY
        ctx.moveTo(b.x - b.w / 2, b.y)
        ctx.quadraticCurveTo(cx - b.w * 0.25, cy, tipX, tipY)
        ctx.quadraticCurveTo(cx + b.w * 0.25, cy, b.x + b.w / 2, b.y)
      }
      ctx.fillStyle = row.fill
      ctx.fill()
      // seed heads on the occasional tall stalk
      let any = false
      ctx.beginPath()
      for (const b of row.blades) {
        if (!b.stalk) continue
        any = true
        const ang = Math.atan2(b.ty - (b.y - b.h * 0.58), b.tx - b.x)
        ctx.moveTo(b.tx, b.ty)
        ctx.ellipse(b.tx, b.ty, 7 * S, 2.4 * S, ang, 0, TAU)
      }
      if (any) ctx.fill()
    }
  }

  // =====================================================================
  // Fireflies
  // =====================================================================
  function newFirefly(): Firefly {
    const basePeriod = rand(2.6, 6.2)
    return {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      fx: 0,
      fy: 0,
      z: 0,
      size: rand(0.85, 1.2),
      heading: rand(0, TAU),
      speed: rand(12, 32),
      n1f: rand(0.25, 0.7),
      n1p: rand(0, TAU),
      n2f: rand(0.9, 1.9),
      n2p: rand(0, TAU),
      hovF: rand(0.25, 0.6),
      hovP: rand(0, TAU),
      bobF: rand(1.2, 2.4),
      basePeriod,
      period: basePeriod,
      phase: rand(0, 1),
      flashT: 99,
      rise: rand(0.07, 0.12),
      decay: rand(0.14, 0.26),
      dbl: Math.random() < 0.18,
      gap: rand(0.42, 0.6),
      peak: 1,
      perched: false,
      respondIn: 0,
      joined: false,
      swarm: null,
      joinT: 0,
      eng: 0,
      rho: 1,
      q1: 1.5,
      q2: 3.5,
      q3: 1.5,
      q4: 3.5,
      lx: 0,
      ly: 0,
      lvx: 0,
      lvy: 0,
      tlx: 0,
      tly: 0,
      dsF: 1,
      su: 0,
      sv: 0,
      sx: 0,
      sy: 0,
      persp: 1,
      ds: 1,
      bright: 0,
      hue: 0,
      vis: 1,
      visDelay: 0
    }
  }

  function placeIdle(f: Firefly) {
    f.z = Math.pow(Math.random(), 0.85) * 0.9 + 0.1
    f.x = rand(-10, W + 10)
    const gy = groundY(f.z)
    f.y = gy - Math.random() * flyH(f.z)
    f.vx = 0
    f.vy = 0
    f.fx = 0
    f.fy = 0
    f.perched = f.z > 0.55 && Math.random() < PERCHED_FRACTION / 0.5
    if (f.perched) {
      f.y = gy + rand(4, 14) * S
      f.peak = 0.7
      f.rise = 0.14
      f.decay = 0.38
      f.dbl = false
    } else {
      f.peak = 1
    }
    f.joined = false
    f.swarm = null
    f.persp = 1
    f.ds = sizeScale(f.z)
    f.hue = 0
    f.phase = Math.random()
    f.flashT = 99
    f.period = f.basePeriod
  }

  function buildFireflies() {
    const n = clamp(Math.round((W * H) / 7200), 60, 230)
    fireflies = []
    for (let i = 0; i < n; i++) {
      const f = newFirefly()
      placeIdle(f)
      fireflies.push(f)
    }
  }

  // A flying male's flash can draw a delayed answer from a perched female nearby.
  function onFlash(f: Firefly) {
    const rr = 170 * S
    for (const o of fireflies) {
      if (!o.perched || o.respondIn > 0 || o.vis < 0.5) continue
      if (Math.abs(o.x - f.x) < rr && Math.abs(o.y - f.y) < rr && Math.random() < 0.3) o.respondIn = rand(0.6, 1.4)
    }
  }

  function freeFlash(f: Firefly, dt: number) {
    f.flashT += dt
    if (f.perched) {
      if (f.respondIn > 0) {
        f.respondIn -= dt
        if (f.respondIn <= 0) {
          f.respondIn = 0
          trigger(f)
        }
      } else if (Math.random() < dt * 0.04) {
        trigger(f)
      }
      return
    }
    f.phase += dt / f.period
    if (f.phase >= 1) {
      f.phase -= 1
      f.period = f.basePeriod * rand(0.85, 1.18)
      trigger(f)
      onFlash(f)
    }
  }

  // Idle flight: slow meandering with hover pauses, a gentle bob, and the
  // "J-stroke" — a dip just before the flash, then a climb while lit.
  function wander(f: Firefly, t: number, dt: number) {
    const zS = 0.3 + 0.9 * f.z
    const turn = Math.sin(t * f.n1f + f.n1p) + 0.6 * Math.sin(t * f.n2f + f.n2p)
    f.heading += turn * 1.1 * dt
    if (Math.random() < dt * 0.22) f.heading += rand(-1.3, 1.3)
    const hov = 0.5 + 0.5 * Math.sin(t * f.hovF + f.hovP)
    const spd = f.speed * S * zS * (0.1 + 0.9 * hov * hov)
    const tvx = Math.cos(f.heading) * spd
    let tvy = Math.sin(f.heading) * spd * 0.5 + Math.sin(t * f.bobF + f.n2p) * 5 * S * zS
    const gy = groundY(f.z)
    const top = gy - flyH(f.z)
    if (f.y < top) tvy += (top - f.y) * 1.2
    else if (f.y > gy) tvy -= (f.y - gy) * 1.2
    if (f.phase > 0.9 && f.flashT > 1) tvy += 24 * S * zS
    if (f.flashT < 0.6) tvy -= 34 * S * zS * Math.sin((Math.PI * f.flashT) / 0.6)
    steerVel(f, tvx, tvy, 85 * S * zS, dt)
  }

  const FLEE_ACCEL = 2400
  const FLEE_MAX = 300
  const FLEE_DECAY = 6.5
  const FLEE_CURL = 0.45
  const fleeRadius = () => Math.max(110, Math.min(W, H) * 0.3)

  function flee(f: Firefly, strength: number, dt: number) {
    if (pointer.active && strength > 0) {
      const dx = f.x - pointer.x
      const dy = f.y - pointer.y
      const d = Math.hypot(dx, dy)
      const R = fleeRadius()
      if (d < R) {
        const fall = 1 - d / R
        const push = fall * fall * FLEE_ACCEL * S * strength * dt
        const inv = d > 0.001 ? 1 / d : 0
        const ux = inv ? dx * inv : Math.cos(f.heading)
        const uy = inv ? dy * inv : Math.sin(f.heading)
        const curl = FLEE_CURL * (f.n1p / Math.PI - 1)
        f.fx += (ux - uy * curl) * push
        f.fy += (uy + ux * curl) * push
        if (f.perched && fall > 0.35) {
          f.perched = false
          f.peak = 1
          f.vy = -30 * S
          trigger(f)
        }
        // a startled firefly flashes
        if (mode !== 'playing' && fall > 0.45 && f.flashT > 1.2 && Math.random() < dt * 4) trigger(f)
      }
    }
    if (f.fx || f.fy) {
      const sp = Math.hypot(f.fx, f.fy)
      const mx = FLEE_MAX * S
      if (sp > mx) {
        f.fx *= mx / sp
        f.fy *= mx / sp
      }
      const k = Math.exp(-FLEE_DECAY * dt)
      f.fx *= k
      f.fy *= k
      if (Math.abs(f.fx) < 0.5 && Math.abs(f.fy) < 0.5) {
        f.fx = 0
        f.fy = 0
      }
    }
  }

  function idleStep(f: Firefly, t: number, dt: number) {
    freeFlash(f, dt)
    if (!f.perched) wander(f, t, dt)
    flee(f, 1, dt)
    if (!f.perched) {
      f.x += (f.vx + f.fx) * dt
      f.y += (f.vy + f.fy) * dt
    } else {
      f.x += f.fx * dt
      f.y += f.fy * dt
    }
    if (f.x < -30) f.x = W + 30
    else if (f.x > W + 30) f.x = -30
    f.ds += (sizeScale(f.z) - f.ds) * damp(3, dt)
    f.hue += (0 - f.hue) * damp(1, dt)
    f.bright = envelope(f) * f.vis
  }

  // =====================================================================
  // Sequence. Swarms are born one at a time: two fireflies meet and whirl
  // around each other, then wander the field drawing more fireflies in.
  // Mature swarms court in pairs — circling each other on a tightening,
  // quickening orbit — and merge, again and again, until one is left.
  // The whole dance slowly drifts up toward where the beacon will be, so
  // the last merge happens right there and the beacon forms in place.
  // Timing is event-driven: the beacon forms once the last swarm settles.
  // =====================================================================
  function phaseAt(t: number): Phase {
    for (let i = ORDER.length - 1; i > 0; i--) {
      const p = ORDER[i] as TimedPhase
      if (t >= TL[p]) return p
    }
    return 'gather'
  }
  const before = (p: Phase) => ORDER.indexOf(phase) < ORDER.indexOf(p)

  let swarms: Swarm[] = []
  let courts: Court[] = [] // pairs of swarms circling each other before merging
  let births: number[] = [] // scheduled birth times
  let birthsDone = false
  let finalAt = 0
  let lastCourt = -1e9
  let lastJoin = 0
  let swarmCap = 1e9
  // From formation on, the cloud lives in its own frame (C), projected with a
  // perspective factor so the final collapse shrinks spacing and size together.
  const C = { x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0 }
  let persp = 1
  const groupR = (n: number) => (8 + 6.5 * Math.sqrt(Math.max(1, n))) * S
  const alive = () => swarms.filter(s => !s.absorbed)
  // swarms higher up are farther away: smaller and tighter
  const heightScale = (y: number) => lerp(0.92, 0.5, smooth(horizonY, beaconAt.y + H * 0.04, y))
  const riseAt = () => smooth(SEQ.riseStart, SEQ.riseEnd, seqT)
  // the centre of the dance: mid-field at first, the beacon's spot at the end
  function homePoint(rise: number): Point {
    return { x: lerp(W * 0.5, beaconAt.x, rise), y: lerp(horizonY + H * 0.03, beaconAt.y, rise) }
  }

  function resetTL() {
    TL.form = 1e9
    TL.collapse = 1e9
    TL.bloom = 1e9
    TL.write = 1e9
    TL.done = 1e9
  }

  function scheduleForm(t0: number) {
    TL.form = t0
    TL.collapse = t0 + SEQ.formDur
    TL.bloom = TL.collapse + SEQ.collapseDur
    TL.write = TL.bloom + SEQ.bloomDur * 0.7
    TL.done = TL.write + writer.duration
  }

  function setupSequence() {
    const N = fireflies.length
    const K = N < 90 ? SEQ.swarms - 1 : SEQ.swarms
    swarms = []
    courts = []
    births = []
    birthsDone = false
    finalAt = 0
    lastCourt = -1e9
    lastJoin = 0
    swarmCap = Math.ceil((N / K) * 1.3)
    for (let k = 0; k < K; k++) births.push(SEQ.firstBirth + k * SEQ.birthGap + (k ? rand(-0.25, 0.25) : 0))
    resetTL()
    persp = 1
    for (const f of fireflies) {
      f.joined = false
      f.eng = 0
      f.swarm = null
      f.joinT = 0
      f.q1 = rand(1.2, 2.6)
      f.q2 = rand(2.8, 5.2)
      f.q3 = rand(1.2, 2.6)
      f.q4 = rand(2.8, 5.2)
      f.lx = 0
      f.ly = 0
      f.lvx = 0
      f.lvy = 0
    }
  }

  function join(f: Firefly, s: Swarm, rho?: number) {
    f.joined = true
    f.swarm = s
    f.joinT = seqT
    lastJoin = seqT
    f.rho = rho ?? Math.sqrt(rand(0.04, 1))
    s.n++
    if (f.perched) {
      f.perched = false
      f.peak = 1
      f.rise = 0.09
      f.decay = 0.2
      f.dbl = false
      f.vy = -26 * S
    }
  }

  // two fireflies find each other, far from the swarms that already exist
  function birthSwarm() {
    const free = fireflies.filter(f => !f.joined && !f.perched && f.x > W * 0.1 && f.x < W * 0.9 && f.z > 0.3)
    if (free.length < 2) return
    let seed = free[0]!
    let best = -1
    for (const f of free) {
      let d = W
      for (const s of swarms) if (!s.absorbed) d = Math.min(d, Math.hypot(f.x - s.x, (f.y - s.y) * 1.4))
      const score = Math.min(d, W * 0.45) + Math.random() * W * 0.12
      if (score > best) {
        best = score
        seed = f
      }
    }
    let mate = free[0] === seed ? free[1]! : free[0]!
    let md = Infinity
    for (const f of free) {
      if (f === seed) continue
      const d = Math.hypot(f.x - seed.x, (f.y - seed.y) * 1.4)
      if (d < md) {
        md = d
        mate = f
      }
    }
    const x = (seed.x + mate.x) / 2
    const y = (seed.y + mate.y) / 2
    const s: Swarm = {
      x,
      y,
      vx: (seed.vx + mate.vx) / 2,
      vy: (seed.vy + mate.vy) / 2,
      heading: rand(0, TAU),
      seed: rand(0, TAU),
      spin: Math.random() < 0.5 ? -1 : 1,
      born: seqT,
      settleAt: seqT,
      nextRecruit: seqT + rand(0.5, 0.8),
      n: 0,
      absorbed: false,
      parent: null,
      court: null,
      cnt: 0,
      cc: 0,
      ss: 0,
      sx: 0,
      sy: 0,
      sw: 0,
      bsum: 0,
      hsum: 0,
      psi: 0,
      lx: x,
      ly: y
    }
    swarms.push(s)
    join(seed, s, 1)
    join(mate, s, 1)
    // one flashes, the other answers
    trigger(seed)
    mate.flashT = -0.35
  }

  // a swarm draws in the nearest loner it can see; bigger, older swarms are
  // brighter and reach farther, and after the last call everyone is drawn in
  function recruit(s: Swarm) {
    if (seqT < s.nextRecruit) return
    const late = seqT > SEQ.lastCall
    if (!late && s.n >= swarmCap) {
      s.nextRecruit = seqT + 0.5
      return
    }
    const age = seqT - s.born
    const R = late ? Infinity : (80 + 50 * age + 9 * s.n) * S
    let best: Firefly | null = null
    let bd = R
    for (const f of fireflies) {
      if (f.joined) continue
      const d = Math.hypot(f.x - s.x, (f.y - s.y) * 1.3)
      if (d < bd) {
        bd = d
        best = f
      }
    }
    s.nextRecruit = seqT + lerp(0.38, 0.09, smooth(2, 30, s.n)) * rand(0.6, 1.4) * (late ? 0.5 : 1)
    if (best) {
      join(best, s)
      if (Math.random() < 0.5) best.flashT = -rand(0.1, 0.4)
    }
  }

  function freeSwarmStep(s: Swarm, others: Swarm[], t: number, dt: number, rise: number, P: Point, single: boolean) {
    const sc = heightScale(s.y)
    s.heading += (Math.sin(t * 0.45 + s.seed) + 0.6 * Math.sin(t * 1.07 + s.seed * 2.3)) * 0.8 * dt
    const spd = lerp(85, 45, smooth(2, 45, s.n)) * S * sc * (single ? 0.35 : 1 - 0.55 * rise)
    let dvx = Math.cos(s.heading) * spd
    let dvy = Math.sin(s.heading) * spd * 0.6
    const kp = single ? 1.3 : lerp(0.05, 0.6, rise)
    dvx += (P.x - s.x) * kp
    dvy += (P.y - s.y) * kp
    const top = lerp(horizonY - H * 0.16, beaconAt.y - H * 0.06, rise)
    const bot = lerp(H * 0.82, beaconAt.y + H * 0.32, rise)
    if (s.x < W * 0.1) dvx += (W * 0.1 - s.x) * 1.5
    if (s.x > W * 0.9) dvx -= (s.x - W * 0.9) * 1.5
    if (s.y < top) dvy += (top - s.y) * 1.5
    if (s.y > bot) dvy -= (s.y - bot) * 1.5
    // keep some room from swarms they aren't courting
    for (const o of others) {
      if (o === s) continue
      const dx = s.x - o.x
      const dy = s.y - o.y
      const d = Math.hypot(dx, dy)
      const rr = (groupR(s.n) + groupR(o.n)) * sc * 1.3
      if (d < rr && d > 0.1) {
        dvx += (dx / d) * (rr - d) * 2
        dvy += (dy / d) * (rr - d) * 2
      }
    }
    steerVel(s, dvx, dvy, 180 * S, dt)
    s.x += s.vx * dt
    s.y += s.vy * dt
    // the heading follows actual travel, so wandering never fights the drift
    let dh = Math.atan2(s.vy, s.vx) - s.heading
    dh -= TAU * Math.round(dh / TAU)
    s.heading += dh * damp(0.8, dt)
  }

  function pickCourt(live: Swarm[]) {
    if (seqT < SEQ.courtFrom || seqT - lastCourt < SEQ.mergeGap) return
    if (courts.length >= (live.length >= 4 ? 2 : 1)) return
    if (live.length === 2 && !birthsDone) return
    const free = live.filter(s => !s.court && seqT - s.born > SEQ.matureAge && seqT > s.settleAt && s.n >= 3)
    if (free.length < 2) return
    const N = fireflies.length
    let pair: [Swarm, Swarm] | null = null
    let bd = Infinity
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        const A = free[i]!
        const B = free[j]!
        const d = Math.hypot(A.x - B.x, (A.y - B.y) * 1.3) * (1 + (A.n + B.n) / N)
        if (d < bd) {
          bd = d
          pair = [A, B]
        }
      }
    }
    if (!pair) return
    const [a, b] = pair
    const c: Court = { a, b, stage: 'approach', t0: seqT, u: 0, s0: 0, th: 0, T: 1, om0: 1, dir: a.spin, x: 0, y: 0, vx: 0, vy: 0 }
    a.court = c
    b.court = c
    courts.push(c)
    lastCourt = seqT
  }

  // a courting pair: first they seek each other out, then circle their common
  // centre on an orbit that tightens and speeds up until they fall together
  function courtStep(c: Court, live: Swarm[], dt: number, rise: number, P: Point) {
    const A = c.a
    const B = c.b
    const nA = A.n
    const nB = B.n
    const n = nA + nB
    const sc = heightScale((A.y + B.y) / 2)
    const last = birthsDone && live.length === 2
    if (c.stage === 'approach') {
      const dx = B.x - A.x
      const dy = B.y - A.y
      const d = Math.hypot(dx, dy) || 0.001
      const s0 = (groupR(nA) + groupR(nB)) * sc * 0.8 + 24 * S
      if (d > s0 * 1.1 && seqT - c.t0 < 2.2) {
        const sp = Math.min(200 * S, d * 1.6)
        // the lighter swarm does most of the travelling; both drift with the dance
        const kp = last ? 0.8 : lerp(0.05, 0.6, rise)
        steerVel(A, (dx / d) * sp * ((2 * nB) / n) + (P.x - A.x) * kp, (dy / d) * sp * ((2 * nB) / n) + (P.y - A.y) * kp, 160 * S, dt)
        steerVel(B, (-dx / d) * sp * ((2 * nA) / n) + (P.x - B.x) * kp, (-dy / d) * sp * ((2 * nA) / n) + (P.y - B.y) * kp, 160 * S, dt)
        A.x += A.vx * dt
        A.y += A.vy * dt
        B.x += B.vx * dt
        B.y += B.vy * dt
        return
      }
      c.stage = 'whirl'
      c.t0 = seqT
      c.s0 = Math.min(d, s0 * 1.6)
      c.th = Math.atan2(dy / 0.6, dx)
      c.x = (A.x * nA + B.x * nB) / n
      c.y = (A.y * nA + B.y * nB) / n
      c.vx = (A.vx * nA + B.vx * nB) / n
      c.vy = (A.vy * nA + B.vy * nB) / n
      c.T = lerp(1.5, 2.1, smooth(6, 120, n))
      c.om0 = lerp(2.2, 1.4, smooth(6, 120, n))
      A.spin = c.dir
      B.spin = c.dir
    }
    c.u = clamp((seqT - c.t0) / c.T, 0, 1)
    const u = c.u
    c.th += c.om0 * (1 + 2.6 * u * u) * c.dir * dt
    const s = c.s0 * Math.pow(1 - u, 0.8)
    const kp = last ? 1.1 : lerp(0.05, 0.6, rise)
    steerVel(c, (P.x - c.x) * kp, (P.y - c.y) * kp, 130 * S, dt)
    c.x += c.vx * dt
    c.y += c.vy * dt
    const ex = Math.cos(c.th)
    const ey = Math.sin(c.th) * 0.6
    spring(A, c.x - (ex * s * nB) / n, c.y - (ey * s * nB) / n, 5, dt)
    spring(B, c.x + (ex * s * nA) / n, c.y + (ey * s * nA) / n, 5, dt)
    if (u < 1) return
    // merge: the bigger swarm takes the smaller one in
    const keep = nA >= nB ? A : B
    const gone = keep === A ? B : A
    gone.absorbed = true
    gone.parent = keep
    gone.court = null
    keep.n += gone.n
    keep.court = null
    keep.settleAt = seqT + 0.45
    keep.vx = c.vx
    keep.vy = c.vy
    keep.heading = Math.atan2(keep.vy, keep.vx) || keep.heading
    for (const f of fireflies) if (f.swarm === gone) f.swarm = keep
    courts.splice(courts.indexOf(c), 1)
  }

  function updateSwarms(t: number, dt: number) {
    while (births.length && seqT >= births[0]!) {
      births.shift()
      birthSwarm()
    }
    if (!births.length) birthsDone = true
    const rise = riseAt()
    const P = homePoint(rise)
    const live = alive()
    const single = birthsDone && live.length === 1
    if (single && !courts.length && !finalAt) finalAt = seqT
    for (const s of live) {
      recruit(s)
      if (!s.court) freeSwarmStep(s, live, t, dt, rise, single ? beaconPos() : P, single)
    }
    pickCourt(live)
    for (const c of courts.slice()) courtStep(c, live, dt, rise, P)
  }

  function groupStats() {
    for (const s of swarms) {
      s.cnt = 0
      s.cc = 0
      s.ss = 0
      s.sx = 0
      s.sy = 0
      s.sw = 0
      s.bsum = 0
      s.hsum = 0
    }
    for (const f of fireflies) {
      if (!f.joined || !f.swarm) continue
      const s = rootOf(f.swarm)
      s.cnt++
      s.cc += Math.cos(TAU * f.phase)
      s.ss += Math.sin(TAU * f.phase)
      const w = 0.3 + f.bright
      s.sx += f.x * w
      s.sy += f.y * w
      s.sw += w
      s.bsum += f.bright
      s.hsum += f.hue
    }
    for (const s of swarms) {
      s.psi = Math.atan2(s.ss, s.cc) / TAU
      if (s.cnt) {
        s.lx = s.sx / s.sw
        s.ly = s.sy / s.sw
      }
    }
  }

  function separation(rs: number) {
    const n = fireflies.length
    const rs2 = rs * rs
    for (const f of fireflies) {
      f.sx = 0
      f.sy = 0
    }
    for (let i = 0; i < n; i++) {
      const a = fireflies[i]!
      if (!a.joined) continue
      for (let j = i + 1; j < n; j++) {
        const b = fireflies[j]!
        if (!b.joined) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d2 = dx * dx + dy * dy
        if (d2 < rs2 && d2 > 1e-4) {
          const d = Math.sqrt(d2)
          const k = (1 - d / rs) / d
          a.sx -= dx * k
          a.sy -= dy * k
          b.sx += dx * k
          b.sy += dy * k
        }
      }
    }
  }

  // A member orbits its swarm's centre: a soft spring holds its own radius,
  // and it is carried around in the swarm's spin while matching its travel.
  // The orbit is a flattened circle — a horizontal ring seen from the side.
  const FLAT = 0.65
  function memberStep(f: Firefly, t: number, dt: number, excite: number) {
    if (!f.swarm) return
    const s = rootOf(f.swarm)
    f.swarm = s
    f.eng = smooth(f.joinT, f.joinT + 1.0, seqT)
    const sc = heightScale(s.y)
    const n = s.n
    const r0 = groupR(n) * sc
    const dx = f.x - s.x
    const dy = (f.y - s.y) / FLAT
    const r = Math.hypot(dx, dy) || 0.001
    // flash in step with its own swarm; a ripple runs outward from the centre
    const offset = -clamp(r / r0, 0, 1.2) * 0.12
    if (f.eng < 0.25 || s.cnt < 2) freeFlash(f, dt)
    else syncFlash(f, s.psi, lerp(1.6, 4.4, Math.max(excite, smooth(2, 40, n))) * f.eng, lerp(1.9, 1.05, excite), offset, dt)

    const R0 = Math.max(6 * S, f.rho * r0)
    const ux = dx / r
    const uy = dy / r
    const om = lerp(3.4, 0.8, smooth(2, 50, n))
    const near = 1 - smooth(R0 * 1.3, R0 * 3, r)
    const tv = om * R0 * near * s.spin
    const ar = clamp(-(r - R0) * 5, -520 * S, 520 * S) * lerp(0.35, 1, f.eng)
    // target velocity: the swarm's own, plus being carried around the ring
    const tvx = s.vx - uy * tv
    const tvy = s.vy + ux * tv * FLAT
    const km = lerp(0.7, 2.6, f.eng)
    let ax = ar * ux + (tvx - f.vx) * km
    let ay = ar * uy * FLAT + (tvy - f.vy) * km
    ax += f.sx * 260 * S
    ay += f.sy * 260 * S
    const na = lerp(25, 45, f.eng) * S * sc
    ax += noiseX(f, t) * na
    ay += noiseY(f, t) * na * 0.8
    const floor = H * 0.88
    const ceil = H * 0.015
    if (f.y > floor) ay -= (f.y - floor) * 10
    if (f.y < ceil) ay += (ceil - f.y) * 6
    f.vx += ax * dt
    f.vy += ay * dt
    const sp = Math.hypot(f.vx, f.vy)
    const vmax = 420 * S
    if (sp > vmax) {
      f.vx *= vmax / sp
      f.vy *= vmax / sp
    }
    flee(f, 0.6, dt)
    f.x += (f.vx + f.fx) * dt
    f.y += (f.vy + f.fy) * dt
    f.persp = sc / 0.92
  }

  // damped spring in the swarm's own frame, with a little hovering noise
  function localStep(f: Firefly, t: number, dt: number, tx: number, ty: number, k: number, zeta: number, noise: number, swirl: number) {
    const c = 2 * Math.sqrt(k) * zeta
    let ax = k * (tx - f.lx) - c * f.lvx + noiseX(f, t) * noise
    let ay = k * (ty - f.ly) - c * f.lvy + noiseY(f, t) * noise
    if (swirl) {
      ax -= f.ly * swirl
      ay += f.lx * swirl
    }
    f.lvx += ax * dt
    f.lvy += ay * dt
    f.lx += f.lvx * dt
    f.ly += f.lvy * dt
    f.x = C.x + f.lx * persp
    f.y = C.y + f.ly * persp
  }

  // the cloud stretches into four rays: each firefly takes the ray its side
  // of the cloud faces, and outer ones head for the tips
  function assignStar() {
    const Rl = clamp(Math.min(W, H) * 0.075, 38, 72)
    const rIn = Rl * 0.34
    const fs = fireflies.slice().sort((a, b) => Math.hypot(a.lx, a.ly) - Math.hypot(b.lx, b.ly))
    const nCore = Math.round(fs.length * 0.12)
    for (const f of fs.slice(0, nCore)) {
      const a = rand(0, TAU)
      const d = Math.sqrt(Math.random()) * rIn * 0.6
      f.tlx = Math.cos(a) * d
      f.tly = Math.sin(a) * d
    }
    const rest = fs.slice(nCore)
    const ang = (f: Firefly) => (((Math.atan2(f.ly, f.lx) + (3 * Math.PI) / 4) % TAU) + TAU) % TAU
    rest.sort((a, b) => ang(a) - ang(b))
    const a0 = rIn * 0.5
    const wBase = rIn * 0.707
    for (let k = 0; k < 4; k++) {
      const arm = rest.slice(Math.round((k * rest.length) / 4), Math.round(((k + 1) * rest.length) / 4))
      const dirA = -Math.PI / 2 + (k * Math.PI) / 2
      const dx = Math.cos(dirA)
      const dy = Math.sin(dirA)
      const n = arm.length
      arm
        .slice()
        .sort((a, b) => a.lx * dx + a.ly * dy - (b.lx * dx + b.ly * dy))
        .forEach((f, i) => {
          f.su = n > 1 ? i / (n - 1) : 0.5
        })
      arm
        .slice()
        .sort((a, b) => -a.lx * dy + a.ly * dx - (-b.lx * dy + b.ly * dx))
        .forEach((f, i) => {
          f.sv = n > 1 ? (i / (n - 1)) * 2 - 1 : 0
        })
      for (const f of arm) {
        const along = Rl - (Rl - a0) * Math.sqrt(1 - f.su * 0.985)
        const half = (wBase * (Rl - along)) / (Rl - a0)
        const lat = f.sv * half * 0.9
        f.tlx = dx * along - dy * lat
        f.tly = dy * along + dx * lat
      }
    }
  }

  function enterPhase(p: Phase) {
    if (p === 'form') {
      if (!finalAt) finalAt = seqT - 1.5
      courts = []
      const N = fireflies.length
      let sx = 0
      let sy = 0
      let vx = 0
      let vy = 0
      for (const f of fireflies) {
        if (!f.joined) {
          f.joined = true
          f.eng = 1
        }
        sx += f.x
        sy += f.y
        vx += f.vx
        vy += f.vy
      }
      C.x = sx / N
      C.y = sy / N
      C.vx = vx / N
      C.vy = vy / N
      persp = 1
      for (const f of fireflies) {
        f.lx = f.x - C.x
        f.ly = f.y - C.y
        f.lvx = f.vx - C.vx
        f.lvy = f.vy - C.vy
        f.dsF = f.ds
      }
      assignStar()
    } else if (p === 'write') {
      writer.start()
    } else if (p === 'done') {
      finish()
    }
  }

  function readyToForm() {
    if (seqT > SEQ.deadline) return true
    if (!birthsDone || courts.length || seqT < SEQ.riseEnd || seqT - lastJoin < 0.8) return false
    const live = alive()
    if (live.length !== 1 || fireflies.some(f => !f.joined)) return false
    const s = live[0]!
    return finalAt > 0 && seqT > finalAt + 1.4 && seqT - s.settleAt > 0.3 && Math.hypot(s.x - beaconAt.x, s.y - beaconAt.y) < 70 * S
  }

  function seqStep(dt: number, t: number) {
    // fixed small substeps keep the springs stable at any frame rate
    const steps = Math.max(1, Math.ceil(dt / (1 / 90)))
    const h = dt / steps
    for (let i = 0; i < steps && mode === 'playing'; i++) seqSub(h, t - dt + h * (i + 1))
  }

  function seqSub(dt: number, t: number) {
    seqT += dt
    if (phase === 'gather' && TL.form > 1e8 && readyToForm()) scheduleForm(seqT)
    const target = ORDER.indexOf(phaseAt(seqT))
    while (ORDER.indexOf(phase) < target) {
      phase = ORDER[ORDER.indexOf(phase) + 1]!
      enterPhase(phase)
    }
    if (mode !== 'playing') return

    const excite = smooth(0, SEQ.riseEnd, seqT)
    const rise = riseAt()
    const steady = phase !== 'gather' ? 1 : finalAt ? smooth(finalAt + 0.2, finalAt + 1.7, seqT) : 0
    const hueT = phase !== 'gather' ? 1 : Math.max(0.3 * rise, finalAt ? smooth(finalAt, finalAt + 1.8, seqT) : 0)

    if (phase === 'gather') {
      updateSwarms(t, dt)
      groupStats()
      separation(11 * S)
      for (const f of fireflies) {
        if (!f.joined) idleStep(f, t, dt)
        else memberStep(f, t, dt, excite)
      }
      airMovers = alive()
        .filter(s => s.cnt > 3)
        .map(s => ({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: groupR(s.cnt) * heightScale(s.y) * 1.4 }))
    } else if (phase === 'form') {
      const u = smooth(TL.form, TL.form + 0.7, seqT)
      spring(C, beaconAt.x, beaconAt.y, 3, dt)
      for (const f of fireflies) {
        f.flashT += dt
        localStep(f, t, dt, f.tlx, f.tly, lerp(3, 16, u), lerp(0.45, 0.75, u), 18 * S, 0)
      }
      airMovers = []
    } else {
      // collapse / bloom: spiral inward like water down a drain
      const u = smooth(TL.collapse, TL.bloom, seqT)
      persp = lerp(1, 0.66, u)
      for (const f of fireflies) {
        f.flashT += dt
        localStep(f, t, dt, 0, 0, lerp(16, 70, u), 0.85, 10 * S, lerp(2, 9, u))
      }
    }

    for (const f of fireflies) {
      if (!f.joined) continue
      const eng = phase === 'gather' ? f.eng : 1
      const dsT = phase === 'gather' ? lerp(sizeScale(f.z), 0.95 * f.persp, eng) : f.dsF * persp
      f.ds += (dsT - f.ds) * damp(3, dt)
      if (phase !== 'gather') f.persp = persp * 0.55
      f.hue += (hueT * eng - f.hue) * damp(3, dt)
      const ember = lerp(0.1, 0.24, excite) * eng
      let b = Math.max(envelope(f), ember, steady * (0.82 + 0.18 * Math.sin(t * 8 + f.n1p)))
      if (phase === 'collapse') b = 1
      if (phase === 'bloom') b = 1 - smooth(TL.bloom, TL.bloom + 0.28, seqT)
      if (phase === 'write') b = 0
      f.bright = b
    }

    if (phase === 'collapse') beaconGrowth = 0
    if (phase === 'bloom' || phase === 'write') beaconGrowth = easeOut(clamp((seqT - TL.bloom) / SEQ.bloomDur, 0, 1))
  }

  // =====================================================================
  // Mode transitions
  // =====================================================================
  function start() {
    if (mode !== 'idle' || destroyed) return
    if (reducedMotion) {
      finish()
      return
    }
    phase = 'gather'
    seqT = 0
    beaconGrowth = 0
    playStartedAt = performance.now()
    setupSequence()
    setMode('playing')
  }

  function finish() {
    phase = 'done'
    beaconGrowth = 1
    swarms = []
    courts = []
    airMovers = []
    const animated = writer.running
    if (!animated) writer.complete()
    // the field slowly comes back to life
    for (const f of fireflies) {
      placeIdle(f)
      f.vis = 0
      f.visDelay = Math.random() < REKINDLE_FRACTION ? rand(1.2, 7) : Infinity
    }
    setMode('done', animated)
  }

  // =====================================================================
  // Drawing
  // =====================================================================
  function drawSprite(img: HTMLCanvasElement, x: number, y: number, R: number, a: number) {
    if (a <= 0.003 || R <= 0) return
    ctx.globalAlpha = Math.min(1, a)
    ctx.drawImage(img, x - R, y - R, R * 2, R * 2)
  }

  // Light sources that scatter in the fog: the swarms, then the beacon.
  function fogLights(t: number) {
    const lights: Light[] = []
    if (mode === 'playing' && before('form')) {
      const N = fireflies.length
      for (const s of alive()) {
        if (s.cnt < 3 || s.bsum < 0.3) continue
        const share = s.cnt / N
        lights.push({
          x: s.lx,
          y: s.ly,
          r: Math.min(W, H) * lerp(0.14, 0.42, Math.sqrt(share)),
          a: Math.min(0.4, (s.bsum / N) * 2.4 * Math.sqrt(share) * 0.6),
          gold: s.hsum / s.cnt
        })
      }
    } else if (mode === 'playing') {
      let sx = 0
      let sy = 0
      let sb = 0
      let sh = 0
      for (const f of fireflies) {
        sx += f.x * f.bright
        sy += f.y * f.bright
        sb += f.bright
        sh += f.hue
      }
      const n = fireflies.length
      if (sb > 0.5 && phase !== 'bloom' && phase !== 'write') {
        lights.push({
          x: sx / sb,
          y: sy / sb,
          r: Math.min(W, H) * 0.42,
          a: Math.min(0.4, clamp((sb / n) * 2.4, 0, 1) * 0.6),
          gold: sh / n
        })
      }
    }
    if (beaconGrowth > 0 || phase === 'collapse') {
      const g = phase === 'collapse' ? 0.5 * smooth(TL.collapse, TL.bloom, seqT) : beaconGrowth
      const flash = phase === 'bloom' || phase === 'write' ? (1 - beaconGrowth) * 1.4 : 0
      const throb = 0.88 + 0.12 * Math.sin(t * 2.1)
      lights.push({ x: beaconAt.x, y: beaconAt.y, r: Math.min(W, H) * (0.7 + flash * 0.4), a: g * throb * 0.5 + flash * 0.6, gold: 1 })
    }
    return lights
  }

  function drawLitFog(t: number) {
    const lights = fogLights(t)
    if (!lights.length) return
    litx.setTransform(1, 0, 0, 1, 0, 0)
    litx.globalCompositeOperation = 'source-over'
    litx.clearRect(0, 0, lit.width, lit.height)
    litx.setTransform(LIT_K, 0, 0, LIT_K, 0, 0)
    litx.globalCompositeOperation = 'lighter'
    for (const L of lights) {
      const gr = litx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r)
      const c = L.gold > 0.5 ? '255,198,128' : '196,238,140'
      const a = Math.min(1, L.a)
      gr.addColorStop(0, `rgba(${c},${a})`)
      gr.addColorStop(0.35, `rgba(${c},${a * 0.35})`)
      gr.addColorStop(1, `rgba(${c},0)`)
      litx.fillStyle = gr
      litx.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2)
    }
    // keep the light only where there is fog to catch it
    litx.setTransform(1, 0, 0, 1, 0, 0)
    litx.globalCompositeOperation = 'destination-in'
    litx.drawImage(fogBack, 0, 0, lit.width, lit.height)
    litx.globalCompositeOperation = 'source-over'
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 1
    ctx.drawImage(lit, 0, 0, W, H)
    // plus a broad soft haze so the light also reads between the wisps
    for (const L of lights) {
      drawSprite(L.gold > 0.5 ? SPR.poolGold : SPR.pool, L.x, L.y, L.r * 1.1, Math.min(0.18, L.a * 0.12))
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  function spike(cx: number, cy: number, ang: number, len: number, w: number, a: number) {
    const dx = Math.cos(ang)
    const dy = Math.sin(ang)
    const gr = ctx.createLinearGradient(cx, cy, cx + dx * len, cy + dy * len)
    gr.addColorStop(0, `rgba(255,246,222,${a})`)
    gr.addColorStop(0.35, `rgba(255,222,160,${a * 0.35})`)
    gr.addColorStop(1, 'rgba(255,210,140,0)')
    ctx.fillStyle = gr
    ctx.beginPath()
    ctx.moveTo(cx - dy * w, cy + dx * w)
    ctx.lineTo(cx + dx * len, cy + dy * len)
    ctx.lineTo(cx + dy * w, cy - dx * w)
    ctx.closePath()
    ctx.fill()
  }

  // the logo's four-point star; tips match its ray lengths
  // (top 146, right 138, bottom 152, left 134)
  function logoStarPath(cx: number, cy: number, R: number) {
    const t = R
    const r = R * 0.945
    const b = R * 1.04
    const l = R * 0.92
    const w = R * 0.1
    ctx.beginPath()
    ctx.moveTo(cx, cy - t)
    ctx.quadraticCurveTo(cx + w, cy - w, cx + r, cy)
    ctx.quadraticCurveTo(cx + w, cy + w, cx, cy + b)
    ctx.quadraticCurveTo(cx - w, cy + w, cx - l, cy)
    ctx.quadraticCurveTo(cx - w, cy - w, cx, cy - t)
    ctx.closePath()
  }

  function drawBeacon(t: number) {
    const B = beaconPos()
    const g = beaconGrowth
    ctx.globalCompositeOperation = 'lighter'

    // collapse: a hot point gathers as the fireflies converge
    if (phase === 'collapse') {
      const k = smooth(TL.collapse, TL.bloom, seqT)
      drawSprite(SPR.starGlow, B.x, B.y, beaconAt.r * (1 + 3 * k), 0.7 * k)
    }
    if (g <= 0) {
      ctx.globalCompositeOperation = 'source-over'
      return
    }

    // bloom flash + shockwave ring
    if (phase === 'bloom' || phase === 'write') {
      drawSprite(SPR.starGlow, B.x, B.y, Math.min(W, H) * (0.15 + 0.5 * g), 0.75 * (1 - g) * (1 - g))
      ctx.globalAlpha = 0.4 * (1 - g)
      ctx.strokeStyle = 'rgba(255,226,170,1)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(B.x, B.y, Math.min(W, H) * 0.32 * g, 0, TAU)
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    const throb = 0.9 + 0.1 * Math.sin(t * 2.1)
    const R = beaconAt.r * g * throb
    drawSprite(SPR.starGlow, B.x, B.y, R * 14, 0.32 * g)
    drawSprite(SPR.starGlow, B.x, B.y, R * 6, 0.4 * g)
    drawSprite(SPR.starGlow, B.x, B.y, R * 2.6, 0.3 * g)

    // faint glints along the rays, a little longer than the star itself
    const sp = 0.3 * g
    spike(B.x, B.y, -Math.PI / 2, R * 2.4, 1.1, sp)
    spike(B.x, B.y, Math.PI / 2, R * 2.4, 1.1, sp)
    spike(B.x, B.y, 0, R * 2.1, 1, sp * 0.8)
    spike(B.x, B.y, Math.PI, R * 2.1, 1, sp * 0.8)

    ctx.globalCompositeOperation = 'source-over'
    logoStarPath(B.x, B.y, R)
    const body = ctx.createRadialGradient(B.x, B.y, 0, B.x, B.y, R)
    body.addColorStop(0, `rgba(255,252,236,${g})`)
    body.addColorStop(0.3, `rgba(255,226,150,${g})`)
    body.addColorStop(1, `rgba(240,168,58,${0.95 * g})`)
    ctx.fillStyle = body
    ctx.fill()
    ctx.globalCompositeOperation = 'lighter'
    drawSprite(SPR.core, B.x, B.y, R * 0.32, 0.75 * g)
    ctx.globalCompositeOperation = 'source-over'
  }

  // 'far' fireflies sit behind the rolling ground fog, 'near' ones in front of it
  function drawFireflies(pass: 'far' | 'near') {
    ctx.globalCompositeOperation = 'lighter'
    for (const f of fireflies) {
      const b = f.bright
      if (b < 0.01) continue
      const isFar = f.ds < 0.72 && f.y > horizonY - H * 0.08
      if ((pass === 'far') !== isFar) continue
      const sz = f.size * f.ds * Math.max(0.8, S)
      const R = sz * 20 * (0.55 + 0.45 * b)
      const h = f.hue
      if (h < 0.99) drawSprite(SPR.haloGreen, f.x, f.y, R, b * (1 - h))
      if (h > 0.01) drawSprite(SPR.haloGold, f.x, f.y, R, b * h)
      drawSprite(SPR.core, f.x, f.y, sz * 2.9, Math.min(1, b * 1.15))
      // light pooling on the field around bright, nearby fireflies
      if (b > 0.2 && f.persp > 0.8) {
        const pr = sz * 46
        drawSprite(h > 0.5 ? SPR.poolGold : SPR.pool, f.x, f.y + pr * 0.15, pr, b * 0.05 * (mode === 'playing' ? 0.55 : 1))
      }
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  // light scattered through the front grass from low fireflies
  function drawSpill() {
    const top = H * 0.78
    ctx.globalCompositeOperation = 'lighter'
    for (const f of fireflies) {
      if (f.bright < 0.15 || f.y < top) continue
      const sz = f.size * f.ds * Math.max(0.75, S)
      drawSprite(f.hue > 0.5 ? SPR.haloGold : SPR.haloGreen, f.x, f.y, sz * 16, f.bright * 0.22)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  function draw(t: number, dt: number) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.drawImage(bg, 0, 0, W, H)
    updateFog(t, dt)
    ctx.drawImage(fogBack, 0, 0, W, H)
    drawFireflies('far')
    ctx.drawImage(fogFront, 0, 0, W, H)
    drawFireflies('near')
    drawLitFog(t)
    drawBeacon(t)
    drawGrass(t, dt)
    drawSpill()
  }

  // =====================================================================
  // Loop
  // =====================================================================
  let rafId = 0
  let last = 0
  let inView = true

  const sceneAtTop = () => {
    const r = sceneEl.getBoundingClientRect()
    return r.top > -8 && r.bottom > window.innerHeight * 0.5
  }

  function frame(now: number) {
    rafId = 0
    if (destroyed || !inView || document.hidden) return
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
    last = now
    clock += dt

    if (mode === 'idle') {
      for (const f of fireflies) idleStep(f, clock, dt)
      // after a short look at the quiet field, the sequence starts by itself
      if (autoStartDelay != null && sceneAtTop()) {
        idleT += dt
        if (idleT > autoStartDelay) start()
      }
    } else if (mode === 'playing') {
      seqStep(dt, clock)
      if (mode === 'playing' && now - playStartedAt > MAX_PLAY_MS) finish()
    } else {
      for (const f of fireflies) {
        if (f.visDelay > 0) {
          f.visDelay -= dt
          f.vis = 0
        } else {
          f.vis = Math.min(1, f.vis + dt / 1.8)
        }
        idleStep(f, clock, dt)
      }
    }

    writer.tick(dt)
    draw(clock, dt)
    rafId = requestAnimationFrame(frame)
  }

  function ensureLoop() {
    if (!rafId && !destroyed && inView && !document.hidden) {
      last = 0
      rafId = requestAnimationFrame(frame)
    }
  }

  function resize() {
    const oldW = W
    const oldH = H
    DPR = Math.min(window.devicePixelRatio || 1, 2)
    W = sceneEl.clientWidth
    H = sceneEl.clientHeight
    if (!W || !H) return
    S = clamp(Math.min(W, H) / 850, 0.6, 1.35)
    horizonY = H * HORIZON
    measureLogo()
    canvas.width = Math.round(W * DPR)
    canvas.height = Math.round(H * DPR)
    buildBackground()
    buildGrass()
    if (!oldW || !oldH || mode === 'idle') {
      buildFireflies()
    } else {
      const sx = W / oldW
      const sy = H / oldH
      for (const m of [...fireflies, ...swarms, ...courts]) {
        m.x *= sx
        m.y *= sy
      }
      C.x *= sx
      C.y *= sy
    }
  }

  // ---- input --------------------------------------------------------------
  // scrolling, swiping or a scroll key while the scene is at the top starts
  // the sequence early; nothing ever blocks the page from scrolling
  window.addEventListener('wheel', (e) => {
    if (mode === 'idle' && e.deltaY > 0 && sceneAtTop()) start()
  }, { passive: true, signal })

  let touchY: number | null = null
  window.addEventListener('touchstart', (e) => {
    touchY = e.touches[0]?.clientY ?? null
  }, { passive: true, signal })
  window.addEventListener('touchmove', (e) => {
    if (mode !== 'idle' || touchY == null || !sceneAtTop()) return
    const dy = touchY - (e.touches[0]?.clientY ?? touchY)
    if (dy > 6) start()
  }, { passive: true, signal })

  const SCROLL_KEYS = new Set(['ArrowDown', 'PageDown', ' ', 'Spacebar', 'End'])
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return
    if (SCROLL_KEYS.has(e.key) && mode === 'idle' && sceneAtTop()) start()
  }, { signal })

  sceneEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
    const r = sceneEl.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const now = performance.now()
    if (pointer.active && pointer.t) {
      const dtp = Math.max(8, now - pointer.t) / 1000
      pointer.vx = lerp(pointer.vx, (x - pointer.x) / dtp, 0.5)
      pointer.vy = lerp(pointer.vy, (y - pointer.y) / dtp, 0.5)
    } else {
      pointer.sx = x
      pointer.sy = y
    }
    pointer.x = x
    pointer.y = y
    pointer.t = now
    pointer.active = true
  }, { signal })
  sceneEl.addEventListener('pointerleave', () => {
    pointer.active = false
    pointer.t = 0
    pointer.vx = 0
    pointer.vy = 0
  }, { signal })
  document.addEventListener('visibilitychange', ensureLoop, { signal })

  let resizeQueued = false
  const resizeObserver = new ResizeObserver(() => {
    if (resizeQueued) return
    resizeQueued = true
    requestAnimationFrame(() => {
      resizeQueued = false
      if (!destroyed) resize()
    })
  })
  resizeObserver.observe(sceneEl)

  const viewObserver = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1]
    if (!e) return
    inView = e.isIntersecting
    // scrolled completely out of view mid-sequence: show the final view, so
    // the lit logo is waiting on return instead of playing unseen
    if (mode === 'playing' && !e.isIntersecting) finish()
    ensureLoop()
  })
  viewObserver.observe(sceneEl)

  resize()
  if (reducedMotion) finish()
  ensureLoop()

  return {
    start,
    destroy() {
      destroyed = true
      listeners.abort()
      resizeObserver.disconnect()
      viewObserver.disconnect()
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
    }
  }
}
