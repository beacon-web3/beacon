// Small numeric helpers shared by the Beacon scene engine and logo writer.

export const TAU = Math.PI * 2

export interface Point {
  x: number
  y: number
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a)

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function smooth(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

// frame-rate independent exponential approach factor
export const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt)

// deterministic PRNG, so prerendered textures look the same every load
export function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ~N(0, 1) from four uniform samples
export const gaussR = (r: () => number) => (r() + r() + r() + r() - 2) * 1.732
