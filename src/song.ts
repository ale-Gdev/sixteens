import { BEATS, type BeatId } from './audio/beats'
import type { Pronouncer } from './engine/dictionary'
import { moveSyllable, placeLine, stepTime, type Bar, type Pocket } from './engine/flow'
import { mapRhymes, type RhymeMap } from './engine/rhyme'
import { readVerse, type Verse } from './engine/verse'

export interface Song {
  id: string
  title: string
  text: string
  beat: BeatId
  bpm: number
  swing: number
  pocket: Pocket
  /** Syllables the writer moved by hand: the steps for a line, under the line's own words. */
  moves: Record<string, number[]>
  /** The writer's own pronunciations: word to a "sounds like" spelling. */
  yours: Record<string, string>
}

export interface Score {
  song: Song
  verse: Verse
  rhymes: RhymeMap
  bars: Bar[]
}

export const DEMO: Omit<Song, 'id'> = {
  title: 'Seven minutes',
  text: [
    'Wrote this in the kitchen with the lights low',
    'Fridge hum in the key of a slight glow',
    'Mama sleeping, so I whisper what the mic knows',
    'Every line a ladder, I just climb it till the night goes',
    '',
    'Notes app full of verses that I never finished',
    'Lost a better vision, kept a weathered image',
    'Never was a clever gimmick, had to test the limit',
    'Say it in a second what I felt in seven minutes',
  ].join('\n'),
  beat: 'kitchen',
  bpm: 88,
  swing: 0.35,
  pocket: 'straight',
  moves: {},
  yours: {},
}

export const newId = () => Math.random().toString(36).slice(2, 10)

export const moveKey = (line: string, pocket: Pocket) => `${pocket}:${line.trim().toLowerCase().replace(/\s+/g, ' ')}`

export function compile(song: Song, pronouncer: Pronouncer): Score {
  const verse = readVerse(song.text, pronouncer)
  const bars = verse.lines.map((line) => {
    const bar = placeLine(line, song.pocket)
    const moved = song.moves[moveKey(line.text, song.pocket)]
    const fits = moved?.length === bar.at.length && moved.every((x, i) => x < bar.steps && x > (moved[i - 1] ?? -1))
    return fits ? { ...bar, at: moved } : bar
  })
  return { song, verse, rhymes: mapRhymes(verse), bars }
}

export function withMove(score: Score, line: number, index: number, to: number): Song {
  const bar = moveSyllable(score.bars[line], index, to)
  return { ...score.song, moves: { ...score.song.moves, [moveKey(score.verse.lines[line].text, score.song.pocket)]: bar.at } }
}

export const barSeconds = (bpm: number) => 240 / bpm

/** Seconds from the top of the verse for every syllable. */
export function plannedTimes(score: Score): number[] {
  const { bpm, swing } = score.song
  return score.bars.flatMap((bar, i) => bar.at.map((step) => i * barSeconds(bpm) + stepTime(step, bar.steps, bpm, swing)))
}

// ---- Share links. The whole song lives in the part of the address after the #, which browsers do
// not send to any server.

const LIMIT = 6000

export async function toLink(song: Song, base = location.origin + location.pathname): Promise<string> {
  const lines = new Set(song.text.split('\n').map((l) => moveKey(l, song.pocket)))
  const moves = Object.fromEntries(Object.entries(song.moves).filter(([k]) => lines.has(k)))
  const json = JSON.stringify([1, song.title, song.text, song.beat, song.bpm, song.swing, song.pocket, moves, song.yours])
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'))
  let binary = ''
  for (const b of packed) binary += String.fromCharCode(b)
  return `${base}#v=${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}

export async function fromLink(hash: string): Promise<Song | null> {
  const code = hash.match(/^#v=([\w-]+)$/)?.[1]
  if (!code || code.length > LIMIT * 2) return null
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const text = new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'), 200_000))
    const [version, title, verse, beat, bpm, swing, pocket, moves, yours] = JSON.parse(text)
    if (version !== 1) return null
    return clean({ id: newId(), title, text: verse, beat, bpm, swing, pocket, moves, yours })
  } catch {
    return null
  }
}

/** Accepts only what a song can be. Links and saved pages both come through here. */
export function clean(raw: unknown): Song | null {
  if (!raw || typeof raw !== 'object') return null
  const x = raw as Record<string, unknown>
  if (typeof x.text !== 'string') return null
  const number = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
  const record = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [])
  return {
    id: typeof x.id === 'string' && x.id ? x.id.slice(0, 40) : newId(),
    title: typeof x.title === 'string' ? x.title.slice(0, 80) : '',
    text: x.text.slice(0, LIMIT),
    beat: BEATS.find((b) => b.id === x.beat)?.id ?? 'kitchen',
    bpm: Math.round(number(x.bpm, 50, 180, 88)),
    swing: number(x.swing, 0, 0.6, 0),
    pocket: x.pocket === 'offbeat' || x.pocket === 'triplet' ? x.pocket : 'straight',
    moves: Object.fromEntries(
      record(x.moves).filter((e): e is [string, number[]] => Array.isArray(e[1]) && e[1].length <= 48 && e[1].every((n) => Number.isInteger(n) && n >= 0 && n < 48)),
    ),
    yours: Object.fromEntries(record(x.yours).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length <= 60).slice(0, 200)),
  }
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, max = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) throw new Error('too big')
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) (out.set(p, at), (at += p.length))
  return out
}

// ---- Pages saved in this browser.

const KEY = 'sixteens.pages'

export function loadPages(): Song[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(raw) ? raw.map(clean).filter((x) => x !== null) : []
  } catch {
    return []
  }
}

/** Returns false when the browser refuses to store (private mode, or full). */
export function savePages(pages: Song[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(pages))
    return true
  } catch {
    return false
  }
}
