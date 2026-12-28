import { TAU, clamp, easeInOut, lerp, smooth, type Point } from './math'

// The logo's viewBox spans the B and its star. The star (the beacon the
// fireflies light on the canvas) is centred at (sx, sy); `ray` is its top
// ray length. Keep in sync with BeaconSceneLogo.vue.
export const LOGO = { vx: 345, vy: 232, vw: 675, vh: 720, sx: 882, sy: 378, ray: 146 }

// seconds: the light's flight from the star, the stroke, its fade, the sheen,
// and the name revealed under the letter once the pen lifts
const WRITE = { fly: 0.5, draw: 2.3, settle: 0.4, sheenAt: 0.15, sheen: 0.9, nameAt: 0.1, name: 1.4 }

// When the ending plays out, the message follows the name after a short pause:
// seconds from the pen lifting (the scene's 'done') until the message fades in.
export const MESSAGE_DELAY = WRITE.nameAt + WRITE.name + 0.45

export interface LogoWriter {
  // sequence time from the start of writing until the pen lifts
  readonly duration: number
  readonly running: boolean
  start: () => void
  complete: () => void
  clear: () => void
  tick: (dt: number) => void
}

/**
 * Writes the logo's B with the beacon's light: the light leaves the star,
 * then draws the letter in one continuous stroke along the mask route
 * (`.logo-route` paths), fades at the end, and a warm sheen crosses the
 * finished letter. `getScale` returns logo px per viewBox unit, so the
 * light keeps a constant on-screen size. `nameEl`, if given, gets the name
 * reveal's progress as its `--p` custom property (0 → 1).
 */
export function createLogoWriter(logoEl: SVGSVGElement, getScale: () => number, nameEl: HTMLElement | null = null): LogoWriter {
  const pieces = [...logoEl.querySelectorAll<SVGPathElement>('.logo-route')]
  const sparkEl = logoEl.querySelector<SVGGElement>('.logo-spark')
  const sheenEl = logoEl.querySelector<SVGElement>('.logo-sheen')
  const lens = pieces.map(p => p.getTotalLength())
  const offs = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0))
  const total = lens.reduce((a, b) => a + b, 0)
  pieces.forEach((p, i) => {
    p.style.strokeDasharray = `${lens[i]} ${lens[i]! + 1}`
  })

  function pointAt(d: number): Point {
    const dd = clamp(d, 0, total)
    let i = pieces.length - 1
    while (i > 0 && dd < offs[i]!) i--
    const p = pieces[i]!.getPointAtLength(clamp(dd - offs[i]!, 0, lens[i]!))
    return { x: p.x, y: p.y }
  }

  // A hand slows into corners and the hairpin and speeds up on straights:
  // speed comes from the route's curvature, integrated into a time → distance
  // table, so the stroke never stops or jumps.
  const STEP = 3
  const pts: Point[] = []
  for (let d = 0; d <= total; d += STEP) pts.push(pointAt(d))
  const n = pts.length
  const speed = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 4)]!
    const b = pts[i]!
    const c = pts[Math.min(n - 1, i + 4)]!
    let q = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x)
    q = Math.abs(q - TAU * Math.round(q / TAU))
    const d = i * STEP
    const ends = (0.3 + 0.7 * smooth(0, 70, d)) * (0.3 + 0.7 * smooth(total, total - 110, d))
    return lerp(1, 0.32, smooth(0.002, 0.03, q / (8 * STEP))) * ends
  })
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < n - 1; i++) speed[i] = (speed[i - 1]! + 2 * speed[i]! + speed[i + 1]!) / 4
  }
  const timeAt = [0]
  for (let i = 1; i < n; i++) {
    timeAt.push(timeAt[i - 1]! + STEP / Math.max(0.05, (speed[i - 1]! + speed[i]!) / 2))
  }

  function distAt(u: number) {
    const tt = clamp(u, 0, 1) * timeAt[n - 1]!
    let lo = 0
    let hi = n - 1
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (timeAt[m]! <= tt) lo = m
      else hi = m
    }
    const f = (tt - timeAt[lo]!) / Math.max(1e-6, timeAt[hi]! - timeAt[lo]!)
    return Math.min(total, (lo + f) * STEP)
  }

  // a gentle arc from the star to the start of the stroke
  function flyPoint(u: number): Point {
    const e = pointAt(0)
    const s = { x: LOGO.sx, y: LOGO.sy }
    const c = { x: lerp(s.x, e.x, 0.45), y: Math.min(s.y, e.y) - 120 }
    const a = 1 - u
    return {
      x: a * a * s.x + 2 * a * u * c.x + u * u * e.x,
      y: a * a * s.y + 2 * a * u * c.y + u * u * e.y
    }
  }

  function reveal(d: number) {
    pieces.forEach((p, i) => {
      const drawn = clamp(d - offs[i]!, 0, lens[i]!)
      // hidden until the pen gets there: a round cap on a zero-length dash
      // would otherwise leave a dot
      p.style.visibility = drawn > 0.01 ? 'visible' : 'hidden'
      p.style.strokeDashoffset = String(lens[i]! - drawn)
    })
  }

  const end = WRITE.fly + WRITE.draw + Math.max(WRITE.settle + WRITE.sheenAt + WRITE.sheen, WRITE.nameAt + WRITE.name)
  let t = -1 // < 0: not started

  function render() {
    let d = 0
    let at: Point | null = null
    let a = 0
    if (t >= 0) {
      const u = (t - WRITE.fly) / WRITE.draw
      if (t < WRITE.fly) {
        const k = easeInOut(t / WRITE.fly)
        at = flyPoint(k)
        a = lerp(0.6, 1, k)
      } else if (u < 1) {
        d = distAt(u)
        at = pointAt(d)
        a = 1
      } else {
        d = total
        const since = t - WRITE.fly - WRITE.draw
        if (since < WRITE.settle) {
          at = pointAt(total)
          a = 1 - since / WRITE.settle
        }
      }
    }
    reveal(d)
    if (sheenEl) {
      const ks = clamp((t - WRITE.fly - WRITE.draw - WRITE.sheenAt) / WRITE.sheen, 0, 1)
      sheenEl.style.opacity = String(t >= 0 ? 0.45 * Math.sin(Math.PI * ks) : 0)
    }
    if (nameEl) {
      const kn = t < 0 ? 0 : clamp((t - WRITE.fly - WRITE.draw - WRITE.nameAt) / WRITE.name, 0, 1)
      nameEl.style.setProperty('--p', easeInOut(kn).toFixed(4))
    }
    if (!sparkEl) return
    if (at) {
      const sc = 0.19 / (getScale() || 0.19)
      const flicker = 0.9 + 0.1 * Math.sin(t * 31) * Math.sin(t * 17)
      sparkEl.setAttribute('transform', `translate(${at.x} ${at.y}) scale(${sc})`)
      sparkEl.style.opacity = String(a * flicker)
    } else {
      sparkEl.style.opacity = '0'
    }
  }

  render()

  return {
    duration: WRITE.fly + WRITE.draw,
    get running() {
      return t >= 0 && t < end
    },
    start() {
      t = 0
      render()
    },
    complete() {
      t = end
      render()
    },
    clear() {
      t = -1
      render()
    },
    tick(dt: number) {
      if (t < 0 || t >= end) return
      t = Math.min(end, t + dt)
      render()
    }
  }
}
