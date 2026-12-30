import type { Line } from './verse'

export type Pocket = 'straight' | 'offbeat' | 'triplet'

export interface Bar {
  /** Grid steps in the bar: 16, or 12 for triplets, doubled when a line is too full. */
  steps: number
  /** Step of each syllable, always rising. */
  at: number[]
  /** Too many syllables even for a doubled grid. */
  overfull: boolean
}

/** How much each step of a beat pulls a stressed syllable, by feel. */
const PULL: Record<Pocket, number[]> = {
  straight: [3, 0, 1.6, 0.2],
  offbeat: [1.6, 0.4, 3, 0.8],
  triplet: [3, 0.7, 0.9],
}

/**
 * Places a line in one 4/4 bar. Chooses the best of all placements (dynamic programming): stressed
 * syllables want the beat, the rhyme wants beat four, a word stays together, punctuation takes a breath.
 */
export function placeLine(line: Line, pocket: Pocket): Bar {
  const syl = line.syllables
  const perBeat = PULL[pocket].length
  const base = perBeat * 4
  const n = syl.length
  if (!n) return { steps: base, at: [], overfull: false }
  const double = n > base - 1
  const steps = double ? base * 2 : base
  if (n > steps) return { steps, at: syl.map((_, i) => Math.min(steps - 1, Math.floor((i * steps) / n))), overfull: true }

  const fine = steps / 4 / perBeat // 1, or 2 on a doubled grid
  const pull = (step: number) => {
    const inBeat = step % (perBeat * fine)
    return inBeat % fine ? -0.2 : PULL[pocket][inBeat / fine]
  }
  const words = new Map(line.words.map((w) => [w.syllables.at(-1), w]))
  let rhyme = n - 1
  while (rhyme > 0 && syl[rhyme].stress === 0) rhyme--
  const beatFour = perBeat * fine * 3
  const comfy = steps / (n + 0.5)

  const local = (i: number, step: number) => {
    let score = (syl[i].stress === 1 ? 1 : syl[i].stress === 2 ? 0.5 : -0.35) * pull(step)
    if (i === rhyme) score += step === beatFour ? 5 : -Math.abs(step - beatFour) * (0.8 / fine)
    if (i === 0) score -= (step / fine) * 0.6
    return score
  }
  const link = (i: number, gap: number) => {
    const prev = syl[i - 1]
    const g = gap / fine
    if (!prev.closes) return g <= 1 ? 0.6 : g <= 2 ? 0.3 : -g * 1.2
    if (words.get(prev)?.pause) return g >= 2 && g <= 4 ? 1.2 : -0.6
    return -0.25 * Math.abs(gap - comfy) ** 1.5
  }

  const best: number[][] = []
  const from: number[][] = []
  for (let i = 0; i < n; i++) {
    best.push(new Array(steps).fill(-Infinity))
    from.push(new Array(steps).fill(-1))
    for (let step = i; step <= steps - (n - i); step++) {
      const here = local(i, step)
      if (i === 0) {
        best[i][step] = here
        continue
      }
      for (let before = i - 1; before < step; before++) {
        const total = best[i - 1][before] + link(i, step - before) + here
        if (total > best[i][step]) {
          best[i][step] = total
          from[i][step] = before
        }
      }
    }
  }
  const at = new Array<number>(n)
  at[n - 1] = best[n - 1].indexOf(Math.max(...best[n - 1]))
  for (let i = n - 1; i > 0; i--) at[i - 1] = from[i][at[i]]
  return { steps, at, overfull: false }
}

/** Moves one syllable and pushes its neighbours along when they are in the way. */
export function moveSyllable(bar: Bar, index: number, to: number): Bar {
  const at = [...bar.at]
  const step = Math.max(index, Math.min(bar.steps - (at.length - index), to))
  at[index] = step
  for (let i = index + 1; i < at.length && at[i] <= at[i - 1]; i++) at[i] = at[i - 1] + 1
  for (let i = index - 1; i >= 0 && at[i] >= at[i + 1]; i--) at[i] = at[i + 1] - 1
  return { ...bar, at }
}

/** Seconds from the start of the bar. Swing (0 to 0.6) delays every second small step. */
export function stepTime(step: number, steps: number, bpm: number, swing = 0): number {
  const beat = 60 / bpm
  const perBeat = steps / 4
  if (perBeat % 4 === 0 && swing) {
    const fine = perBeat / 4
    const sixteenth = step / fine
    const pair = Math.floor(sixteenth / 2)
    const inPair = sixteenth - pair * 2
    const long = 1 + swing * 0.5
    const warped = inPair <= 1 ? inPair * long : long + (inPair - 1) * (2 - long)
    return ((pair * 2 + warped) * beat) / 4
  }
  return (step * beat) / perBeat
}

export function feel(syllables: number): string {
  const perBeat = syllables / 4
  if (perBeat < 2) return 'laid back'
  if (perBeat <= 2.75) return 'steady'
  if (perBeat <= 3.75) return 'busy'
  return 'double time'
}
