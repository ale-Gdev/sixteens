// The pocket check: finds where syllables start in a recorded take and compares them with the grid.

export interface Heard {
  /** Seconds each planned syllable was early (negative) or late (positive), after the overall lean is
   *  taken out. null when no syllable was heard near it. */
  offsets: (number | null)[]
  /** Seconds the whole take sits behind the grid. Includes any delay the computer did not report. */
  lean: number
  /** Typical distance from the pocket, in seconds. Smaller is tighter. */
  spread: number
  /** Share of planned syllables that were heard. */
  found: number
}

const HOP = 0.005

/** Loudness of the voice every 5 ms, in decibels. Low rumble and hiss are filtered out first. */
function envelope(pcm: Float32Array, rate: number): Float32Array {
  const hop = Math.round(rate * HOP)
  const out = new Float32Array(Math.floor(pcm.length / hop))
  const high = Math.exp((-2 * Math.PI * 200) / rate)
  const low = 1 - Math.exp((-2 * Math.PI * 3000) / rate)
  let x1 = 0
  let hp = 0
  let lp = 0
  for (let f = 0; f < out.length; f++) {
    let sum = 0
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      hp = high * (hp + pcm[i] - x1)
      x1 = pcm[i]
      lp += low * (hp - lp)
      sum += lp * lp
    }
    out[f] = 10 * Math.log10(sum / hop + 1e-9)
  }
  return out
}

/** Times, in seconds, where a syllable starts. */
export function findOnsets(pcm: Float32Array, rate: number): { at: number; strength: number }[] {
  const db = envelope(pcm, rate)
  if (db.length < 20) return []
  const sorted = Float32Array.from(db).sort()
  const quiet = sorted[Math.floor(sorted.length * 0.1)]
  const loud = sorted[Math.floor(sorted.length * 0.95)]
  if (loud - quiet < 9 || loud < -65) return [] // silence, or steady noise
  const floor = Math.max(quiet + 6, loud - 32)

  // How much louder the next 25 ms are than the 25 ms before.
  const W = 5
  const rise = new Float32Array(db.length)
  for (let i = W; i < db.length - W; i++) {
    let after = 0
    let before = 0
    for (let k = 0; k < W; k++) {
      after += Math.max(db[i + k], floor - 6)
      before += Math.max(db[i - 1 - k], floor - 6)
    }
    rise[i] = (after - before) / W
  }
  const hits: { at: number; strength: number }[] = []
  for (let i = W; i < db.length - W; i++) {
    if (rise[i] < 3.5) continue
    let top = true
    for (let k = Math.max(0, i - 8); k <= Math.min(db.length - 1, i + 8); k++) if (rise[k] > rise[i] || (rise[k] === rise[i] && k < i)) top = false
    if (!top) continue
    const peak = Math.max(...db.subarray(i, Math.min(db.length, i + 12)))
    if (peak > floor) hits.push({ at: i * HOP, strength: rise[i] })
  }
  return hits
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0
}

/** Pairs planned times with heard times, in order, skipping either side when that is cheaper. */
function pair(planned: number[], heard: number[], shift: number, reach: number): (number | null)[] {
  const n = planned.length
  const m = heard.length
  const skipPlan = 1
  const skipHeard = 0.35
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1))
  for (let i = 1; i <= n; i++) cost[i][0] = i * skipPlan
  for (let j = 1; j <= m; j++) cost[0][j] = j * skipHeard
  const gap = (i: number, j: number) => Math.abs(heard[j - 1] - planned[i - 1] - shift) / reach
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const g = gap(i, j)
      const match = g > 1 ? Infinity : cost[i - 1][j - 1] + g * g
      cost[i][j] = Math.min(match, cost[i - 1][j] + skipPlan, cost[i][j - 1] + skipHeard)
    }
  }
  const out = new Array<number | null>(n).fill(null)
  let i = n
  let j = m
  while (i > 0 && j > 0) {
    const g = gap(i, j)
    if (g <= 1 && Math.abs(cost[i][j] - (cost[i - 1][j - 1] + g * g)) < 1e-9) {
      out[i - 1] = heard[j - 1] - planned[i - 1]
      i--
      j--
    } else if (Math.abs(cost[i][j] - (cost[i - 1][j] + skipPlan)) < 1e-9) i--
    else j--
  }
  return out
}

/** Compares a take with the grid. `planned` is in seconds from the first sample of `pcm`. */
export function checkPocket(pcm: Float32Array, rate: number, planned: number[]): Heard | null {
  const heard = findOnsets(pcm, rate).map((h) => h.at)
  if (!planned.length || heard.length < 3) return null

  // First find the lean: the shift where the most syllables line up closely.
  let lean = 0
  let best = -1
  for (let shift = -0.15; shift <= 0.35; shift += 0.005) {
    let score = 0
    let j = 0
    for (const p of planned) {
      while (j < heard.length - 1 && Math.abs(heard[j + 1] - p - shift) <= Math.abs(heard[j] - p - shift)) j++
      const d = Math.abs(heard[j] - p - shift)
      score += Math.exp(-((d / 0.03) ** 2))
    }
    score -= Math.abs(shift) * 0.5 // between equals, prefer the smaller shift
    if (score > best) (best = score, lean = shift)
  }
  let raw = pair(planned, heard, lean, 0.12)
  const seen = raw.filter((x): x is number => x !== null)
  if (seen.length < Math.max(3, planned.length * 0.25)) return null
  lean = median(seen)
  raw = pair(planned, heard, lean, 0.12)
  const offsets = raw.map((x) => (x === null ? null : x - lean))
  const hit = offsets.filter((x): x is number => x !== null)
  return { offsets, lean, spread: median(hit.map(Math.abs)) * 1.4826, found: hit.length / planned.length }
}
