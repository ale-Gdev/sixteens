// Every beat is played by small synthesizers, one bar at a time. No samples, so nothing to clear.
import { stepTime } from '../engine/flow'
import { noise } from './noise'

export type BeatId = 'kitchen' | 'nightbus' | 'stairwell' | 'click'

export interface Beat {
  id: BeatId
  name: string
  about: string
  bpm: number
  swing: number
}

export const BEATS: Beat[] = [
  { id: 'kitchen', name: 'Kitchen', about: 'dusty drums, warm keys', bpm: 88, swing: 0.35 },
  { id: 'nightbus', name: 'Night bus', about: 'half-time, long 808s', bpm: 72, swing: 0 },
  { id: 'stairwell', name: 'Stairwell', about: 'sparse, sliding bass', bpm: 71, swing: 0 },
  { id: 'click', name: 'Just a click', about: 'nothing in the way', bpm: 85, swing: 0 },
]

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Plays one bar of a beat into `out`, starting at `at` seconds. */
export function playBar(ctx: BaseAudioContext, out: AudioNode, id: BeatId, bar: number, at: number, bpm: number, swing: number) {
  const t = (step: number) => at + stepTime(step, 16, bpm, swing)
  const beat = 60 / bpm
  const kit = instruments(ctx, out)

  if (id === 'click') {
    for (let b = 0; b < 4; b++) kit.click(t(b * 4), b === 0)
    return
  }

  if (id === 'kitchen') {
    const kicks = bar % 2 ? [0, 3, 10] : [0, 7, 10]
    kicks.forEach((s, i) => kit.kick(t(s), i ? 0.75 : 0.95, 0.2))
    ;[4, 12].forEach((s) => kit.snare(t(s), 0.75))
    if (bar % 4 === 3) kit.snare(t(15), 0.22)
    for (let s = 0; s < 16; s += 2) kit.hat(t(s), s % 4 ? 0.2 : 0.3, 0.04)
    kit.hat(t(14), 0.2, 0.16)
    const chords = [[57, 60, 64, 67, 71], [53, 57, 60, 64, 67], [50, 57, 60, 65, 69], [52, 56, 62, 67, 71]]
    const chord = chords[bar % 4]
    kit.keys(t(0), chord, beat * 1.6, 0.16)
    kit.keys(t(10), chord.slice(1), beat * 1.1, 0.1)
    kit.bass(t(0), hz(chord[0] - 24), beat * 1.3, 0.4)
    kit.bass(t(10), hz(chord[0] - 24), beat * 0.9, 0.32)
    return
  }

  if (id === 'nightbus') {
    const roots = [41, 41, 37, 39]
    const root = roots[bar % 4]
    ;(bar % 2 ? [0, 6, 11] : [0, 10]).forEach((s, i) => {
      kit.kick(t(s), 0.8, 0.12)
      kit.bass(t(s), hz(root - 5), beat * (i ? 0.9 : 1.7), 0.55, true)
    })
    kit.clap(t(8), 0.6)
    for (let s = 0; s < 16; s++) kit.hat(t(s), s % 4 === 0 ? 0.24 : s % 2 ? 0.1 : 0.17, 0.03)
    if (bar % 2) for (let r = 0; r < 6; r++) kit.hat(t(14) + (r * beat) / 12, 0.08 + r * 0.02, 0.025)
    const bell = [77, 80, 84, 82]
    bell.forEach((n, i) => kit.bell(t(i * 4 + 2), hz(n + (bar % 4 === 2 ? -4 : 0)), 0.06))
    kit.pad(t(0), [root + 12, root + 19, root + 27], beat * 4, 0.045)
    return
  }

  // stairwell
  const root = [38, 38, 34, 36][bar % 4]
  ;[0, 7, 10].forEach((s) => kit.kick(t(s), 0.8, 0.12))
  kit.bass(t(0), hz(root), beat * 1.5, 0.5, true, hz(root))
  kit.bass(t(7), hz(root + 7), beat * 0.7, 0.42, true, hz(root + 12))
  kit.bass(t(10), hz(root), beat * 1.2, 0.46, true, hz(root - 2))
  kit.snare(t(6), 0.4)
  kit.snare(t(12), 0.62)
  for (let s = 0; s < 12; s++) if (s % 3 !== 1 || s === 4) kit.hat(at + (s * beat) / 3, s % 3 ? 0.12 : 0.22, 0.03)
  ;[62, 65, 69].forEach((n, i) => kit.keys(t(i * 5), [n + (bar % 4 === 2 ? -4 : 0)], beat * 1.2, 0.12))
}

export function countIn(ctx: BaseAudioContext, out: AudioNode, at: number, bpm: number) {
  const kit = instruments(ctx, out)
  for (let b = 0; b < 4; b++) kit.click(at + (b * 60) / bpm, b === 0)
}

function instruments(ctx: BaseAudioContext, out: AudioNode) {
  const envelope = (at: number, level: number, length: number, attack = 0.002) => {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(level, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(length, attack + 0.01))
    g.connect(out)
    return g
  }
  const tone = (type: OscillatorType, freq: number, at: number, length: number, to: AudioNode) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, at)
    o.connect(to)
    o.start(at)
    o.stop(at + length + 0.05)
    return o
  }
  const hiss = (at: number, length: number, type: BiquadFilterType, freq: number, q: number, to: AudioNode) => {
    const src = ctx.createBufferSource()
    src.buffer = noise(ctx)
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    src.connect(f).connect(to)
    src.start(at, (at * 3.7) % 1.2, length + 0.05)
  }
  return {
    kick(at: number, level: number, length: number) {
      const o = tone('sine', 150, at, length, envelope(at, level, length + 0.08))
      o.frequency.exponentialRampToValueAtTime(48, at + 0.07)
      hiss(at, 0.01, 'lowpass', 2500, 0.7, envelope(at, level * 0.3, 0.012))
    },
    snare(at: number, level: number) {
      hiss(at, 0.16, 'highpass', 1500, 0.6, envelope(at, level * 0.55, 0.16))
      tone('triangle', 190, at, 0.09, envelope(at, level * 0.6, 0.09)).frequency.exponentialRampToValueAtTime(140, at + 0.06)
    },
    clap(at: number, level: number) {
      ;[0, 0.011, 0.023].forEach((d, i) => hiss(at + d, i === 2 ? 0.17 : 0.012, 'bandpass', 1600, 0.9, envelope(at + d, level * 0.8, i === 2 ? 0.17 : 0.014)))
    },
    hat(at: number, level: number, length: number) {
      hiss(at, length, 'highpass', 8500, 0.8, envelope(at, level * 0.8, length))
    },
    click(at: number, first: boolean) {
      tone('sine', first ? 1760 : 1175, at, 0.05, envelope(at, 0.35, 0.05))
    },
    bass(at: number, freq: number, length: number, level: number, long = false, slideTo?: number) {
      const g = envelope(at, level, length, 0.008)
      const o = tone('sine', freq, at, length, g)
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + length * 0.8)
      // A quiet octave above keeps the bass audible on phone speakers.
      const upper = ctx.createGain()
      upper.gain.value = long ? 0.22 : 0.14
      upper.connect(g)
      const o2 = tone('triangle', freq * 2, at, length, upper)
      if (slideTo) o2.frequency.exponentialRampToValueAtTime(slideTo * 2, at + length * 0.8)
    },
    keys(at: number, notes: number[], length: number, level: number) {
      const soft = ctx.createBiquadFilter()
      soft.type = 'lowpass'
      soft.frequency.setValueAtTime(2400, at)
      soft.frequency.exponentialRampToValueAtTime(700, at + length)
      soft.connect(envelope(at, level, length, 0.006))
      notes.forEach((n, i) => {
        tone('sine', hz(n), at + i * 0.006, length, soft)
        const bright = ctx.createGain()
        bright.gain.setValueAtTime(0.35, at)
        bright.gain.exponentialRampToValueAtTime(0.02, at + 0.35)
        bright.connect(soft)
        tone('triangle', hz(n) * 2.003, at + i * 0.006, length, bright)
      })
    },
    bell(at: number, freq: number, level: number) {
      const g = envelope(at, level, 0.9)
      tone('sine', freq, at, 0.9, g)
      tone('sine', freq * 2.76, at, 0.3, envelope(at, level * 0.4, 0.25))
    },
    pad(at: number, notes: number[], length: number, level: number) {
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(level, at + length * 0.3)
      g.gain.linearRampToValueAtTime(0, at + length)
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 900
      f.connect(g).connect(out)
      notes.forEach((n) => [-4, 5].forEach((cents) => (tone('sawtooth', hz(n), at, length, f).detune.value = cents)))
    },
  }
}
