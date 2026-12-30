// The mumble: a small formant synthesizer. It has no recordings in it. Each syllable's vowel is
// built from the resonances a mouth makes for that vowel, so you hear the rhythm and the rhymes of a
// verse without hearing the words.
import type { Syllable } from '../engine/verse'
import { noise } from './noise'

type Formants = [number, number, number]

// Average adult formants in Hz (after Peterson and Barney, 1952), rounded.
const VOWEL: Record<string, Formants> = {
  IY: [280, 2280, 3000], IH: [400, 1980, 2560], EH: [540, 1840, 2490], AE: [660, 1720, 2410], AH: [630, 1200, 2400],
  AA: [730, 1100, 2440], AO: [580, 860, 2410], UH: [440, 1030, 2250], UW: [310, 880, 2250], ER: [480, 1350, 1700],
}
/** Diphthongs move from one vowel to another. */
const GLIDE: Record<string, [Formants, Formants]> = {
  EY: [[480, 1980, 2550], VOWEL.IY], AY: [VOWEL.AA, [360, 2100, 2700]], AW: [VOWEL.AA, [380, 900, 2300]],
  OW: [[520, 960, 2400], [360, 820, 2300]], OY: [VOWEL.AO, [380, 2050, 2650]],
}
/** Where the mouth starts for a consonant, so the vowel slides out of it. */
const LOCUS: Record<string, Formants> = {
  B: [220, 900, 2300], P: [300, 950, 2300], M: [250, 950, 2200], W: [300, 640, 2200], F: [300, 1100, 2300], V: [250, 1100, 2300],
  D: [220, 1750, 2700], T: [300, 1800, 2700], N: [250, 1500, 2500], L: [360, 1250, 2700], S: [300, 1750, 2600], Z: [250, 1750, 2600],
  TH: [300, 1450, 2550], DH: [250, 1450, 2550], R: [330, 1100, 1600], Y: [270, 2200, 3000], SH: [300, 1950, 2600], ZH: [250, 1950, 2600],
  CH: [300, 1950, 2600], JH: [250, 1950, 2600], G: [220, 2000, 2500], K: [300, 2000, 2500], NG: [250, 2000, 2500], HH: [500, 1500, 2500],
}
/** Breath noise: centre in Hz, length in seconds, level. */
const BREATH: Record<string, [number, number, number]> = {
  P: [900, 0.012, 0.5], T: [4200, 0.018, 0.5], K: [2100, 0.02, 0.5], B: [700, 0.008, 0.25], D: [3400, 0.01, 0.22], G: [1700, 0.012, 0.25],
  CH: [3200, 0.05, 0.4], JH: [2800, 0.035, 0.25], S: [6600, 0.07, 0.3], Z: [6200, 0.05, 0.16], SH: [3300, 0.07, 0.34], ZH: [3000, 0.05, 0.18],
  F: [5200, 0.055, 0.14], V: [3000, 0.03, 0.07], TH: [5600, 0.045, 0.12], DH: [2600, 0.02, 0.06], HH: [1500, 0.045, 0.14],
}

export interface Mumble {
  /** Seconds, on the context's clock, when the vowel should land. */
  at: number
  /** Room until the next syllable, in seconds. */
  room: number
  /** 0 to 1 through the line, for the way a phrase falls. */
  through: number
  /** The rhyme of the line: longer and a little higher. */
  lands: boolean
}

/** Schedules one syllable on `out`. Works on live and offline contexts alike. */
export function mumble(ctx: BaseAudioContext, out: AudioNode, s: Pick<Syllable, 'onset' | 'vowel' | 'coda' | 'stress'>, m: Mumble, pitch = 112) {
  const strong = s.stress === 1 || m.lands
  const length = Math.max(0.05, Math.min(m.room * (strong ? 0.92 : 0.8), m.lands ? 0.42 : strong ? 0.26 : 0.17))
  const [from, to] = GLIDE[s.vowel] ?? [VOWEL[s.vowel] ?? VOWEL.AH, VOWEL[s.vowel] ?? VOWEL.AH]
  const before = s.onset.at(-1)
  const after = s.coda[0]
  const start = LOCUS[before ?? ''] ?? from
  const slide = before && 'L R W Y M N'.split(' ').includes(before) ? 0.055 : 0.03
  const end = after && LOCUS[after] ? LOCUS[after] : to

  const semis = (strong ? 2.5 : 0) + (m.lands ? 1.5 : 0) - m.through * 3
  const hz = pitch * 2 ** (semis / 12)
  const voice = ctx.createOscillator()
  voice.type = 'sawtooth'
  voice.frequency.setValueAtTime(hz * 1.03, m.at)
  voice.frequency.linearRampToValueAtTime(hz * (m.lands ? 0.9 : 0.97), m.at + length)

  const amp = ctx.createGain()
  const level = s.stress === 1 ? 0.95 : s.stress === 2 ? 0.75 : 0.5
  const hold = Math.max(0.02, length - 0.045)
  amp.gain.setValueAtTime(0, Math.max(0, m.at - 0.012))
  amp.gain.linearRampToValueAtTime(level, m.at + 0.014)
  amp.gain.setValueAtTime(level, m.at + hold * 0.6)
  amp.gain.linearRampToValueAtTime(level * 0.7, m.at + hold)
  amp.gain.linearRampToValueAtTime(0, m.at + length)
  amp.connect(out)

  ;[1, 0.62, 0.22].forEach((gain, i) => {
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = from[i] / [90, 120, 170][i]
    band.frequency.setValueAtTime(start[i], Math.max(0, m.at - 0.012))
    band.frequency.linearRampToValueAtTime(from[i], m.at + slide)
    band.frequency.linearRampToValueAtTime(to[i], m.at + Math.max(slide + 0.01, hold * 0.85))
    if (after) band.frequency.linearRampToValueAtTime((to[i] + end[i]) / 2, m.at + length)
    const mix = ctx.createGain()
    mix.gain.value = gain * 2.4
    voice.connect(band).connect(mix).connect(amp)
  })
  voice.start(Math.max(0, m.at - 0.012))
  voice.stop(m.at + length + 0.02)

  // Consonants arrive before the beat; the vowel is what lands on it.
  let lead = m.at - 0.006
  for (const c of [...s.onset].reverse()) {
    const b = BREATH[c]
    if (!b) continue
    lead -= b[1]
    breath(ctx, out, lead, b, strong ? 1 : 0.7)
  }
  const last = s.coda.map((c) => BREATH[c]).findLast(Boolean)
  if (last && m.room > 0.12) breath(ctx, out, m.at + length - 0.005, last, 0.5)
}

function breath(ctx: BaseAudioContext, out: AudioNode, at: number, [hz, length, level]: [number, number, number], scale: number) {
  if (at < 0) return
  const src = ctx.createBufferSource()
  src.buffer = noise(ctx)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = hz
  band.Q.value = 1.4
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(level * scale, at + Math.min(0.012, length * 0.4))
  amp.gain.linearRampToValueAtTime(0, at + length)
  src.connect(band).connect(amp).connect(out)
  src.start(at, (at * 7.3) % 1.5, length + 0.02)
}
