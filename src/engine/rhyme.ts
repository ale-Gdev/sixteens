import { decode, type Dictionary, type Pronouncer } from './dictionary'
import { syllabify, type Syllable, type Verse } from './verse'

/** The sound families the app gives a color. Order is the order of the legend. */
export const SOUNDS = [
  { id: 'IY', name: 'ee', as: 'dream' },
  { id: 'IH', name: 'ih', as: 'limit' },
  { id: 'EH', name: 'eh', as: 'never' },
  { id: 'AE', name: 'a', as: 'back' },
  { id: 'EY', name: 'ay', as: 'chain' },
  { id: 'AY', name: 'eye', as: 'night' },
  { id: 'AA', name: 'ah', as: 'got' },
  { id: 'OW', name: 'oh', as: 'low' },
  { id: 'UW', name: 'oo', as: 'move' },
  { id: 'AH', name: 'uh', as: 'love' },
  { id: 'AW', name: 'ow', as: 'loud' },
  { id: 'ER', name: 'er', as: 'word' },
  { id: 'OY', name: 'oy', as: 'noise' },
] as const

export type SoundId = (typeof SOUNDS)[number]['id']

const FAMILY: Record<string, SoundId> = { AO: 'AA', UH: 'AH' }
export const soundOf = (vowel: string): SoundId => FAMILY[vowel] ?? (vowel as SoundId)

type Sounding = Pick<Syllable, 'vowel' | 'stress' | 'coda'>

/** The worn-down vowel of an unstressed syllable: the ends of "kitchen" and "limit", and most small words. */
const reduced = (s: Pick<Sounding, 'vowel' | 'stress'>) => s.stress === 0 && (s.vowel === 'AH' || s.vowel === 'IH')

/** The color family of a syllable where it stands. */
export const colorOf = (s: Pick<Sounding, 'vowel' | 'stress'>): SoundId => (reduced(s) ? 'AH' : soundOf(s.vowel))

/** Vowel key. R changes a vowel so much ("fall", "for") that those stay apart. */
const key = (s: Sounding) => (s.coda[0] === 'R' ? `${s.vowel}R` : soundOf(s.vowel))

export const vowelsMatch = (a: Sounding, b: Sounding) => (reduced(a) || reduced(b) ? reduced(a) && reduced(b) : key(a) === key(b))

/** At the end of a line the ear forgives more: "never finished" and "seven minutes" land together. */
const weak = (s: Sounding) => reduced(s) || (s.vowel === 'ER' && s.stress === 0)
const endsMatch = (a: Sounding, b: Sounding) => (weak(a) && weak(b)) || vowelsMatch(a, b)

const KINDS = ['P T K', 'B D G', 'M N NG', 'S Z SH ZH CH JH', 'F TH V DH', 'L', 'R'].map((x) => x.split(' '))
const kind = (c: string) => KINDS.findIndex((k) => k.includes(c))

/** 2 when the endings are the same, 1 when they are close enough to slant, 0 when they are not. */
function codaMatch(a: string[], b: string[]): 0 | 1 | 2 {
  if (a.join() === b.join()) return 2
  if (!a.length || !b.length) {
    const only = a.length ? a : b
    return only.length === 1 && 'S Z'.split(' ').includes(only[0]) ? 1 : 0 // low / lows
  }
  return kind(a[0]) === kind(b[0]) || kind(a.at(-1)!) === kind(b.at(-1)!) ? 1 : 0
}

export interface RhymeMap {
  /** One per syllable: 0 plain, 1 echoes a vowel nearby, 2 rhymes, 3 is part of a multi. */
  level: number[]
  /** One letter per line. */
  scheme: string[]
  /** Share of syllables at level 2 or 3. */
  density: number
  /** Line endings that rhyme, longest shared tail first. */
  families: { letter: string; tails: string[]; lines: number[]; syllables: number }[]
}

const REACH = 4 // lines

export function mapRhymes(verse: Verse): RhymeMap {
  const s = verse.syllables
  const level = new Array<number>(s.length).fill(0)
  const raise = (i: number, to: number) => {
    if (level[i] < to) level[i] = to
  }
  const wordOf = (i: number) => verse.words[s[i].word]
  const spelled = (i: number) => wordOf(i).text.toLowerCase()

  // Multis: the same run of vowels turning up again within a few lines.
  // run[j] is the length of the match ending at (i, j).
  let above = new Array<number>(s.length + 1).fill(0)
  for (let i = 0; i < s.length; i++) {
    const run = new Array<number>(s.length + 1).fill(0)
    for (let j = i + 1; j < s.length && s[j].line - s[i].line <= REACH; j++) {
      if (!vowelsMatch(s[i], s[j])) continue
      const sameLines = i > 0 && s[i - 1].line === s[i].line && s[j - 1].line === s[j].line
      run[j + 1] = (sameLines ? above[j] : 0) + 1
      const length = Math.min(run[j + 1], j - i)
      const more = i + 1 < s.length && j + 1 < s.length && s[i + 1].line === s[i].line && s[j + 1].line === s[j].line && vowelsMatch(s[i + 1], s[j + 1])
      if (length < 2 || more) continue
      markRun(i - length + 1, j - length + 1, length)
    }
    above = run
  }

  function markRun(a: number, b: number, length: number) {
    // Trim small words off the ends: "in the kitchen" and "in the kingdom" rhyme on kitchen.
    while (length > 0 && !strong(a) && !strong(b)) (a++, b++, length--)
    if (length < 2) return
    let weight = 0
    let fresh = false
    for (let k = 0; k < length; k++) {
      if (s[a + k].stress > 0 && s[b + k].stress > 0) weight++
      if (spelled(a + k) !== spelled(b + k) && s[a + k].stress > 0) fresh = true
    }
    const ends = isLineEnd(a + length - 1) && isLineEnd(b + length - 1)
    if (!fresh || weight < 1 || (weight < 2 && !ends && length < 3 && !wholeWord(a, b, length))) return
    // The small words inside a chain ("test the limit") carry it but are not lit themselves.
    for (let k = 0; k < length; k++) {
      if (!filler(a + k)) raise(a + k, 3)
      if (!filler(b + k)) raise(b + k, 3)
    }
  }
  function filler(i: number) {
    return wordOf(i).small && s[i].stress === 0
  }
  function strong(i: number) {
    return s[i].stress > 0
  }
  function isLineEnd(i: number) {
    return i === s.length - 1 || s[i + 1].line !== s[i].line
  }
  function wholeWord(a: number, b: number, length: number) {
    return s[a + length - 1].closes && s[b + length - 1].closes && wordOf(a) !== undefined && s[a].word === s[a + length - 1].word && s[b].word === s[b + length - 1].word
  }

  // Single stressed syllables that rhyme with a neighbour.
  for (let i = 0; i < s.length; i++) {
    if (!strong(i)) continue
    for (let j = i + 1; j < s.length && s[j].line - s[i].line <= 2; j++) {
      if (!strong(j) || spelled(i) === spelled(j) || key(s[i]) !== key(s[j])) continue
      const near = s[j].line - s[i].line
      const coda = codaMatch(s[i].coda, s[j].coda)
      const lands = s[i].closes && s[j].closes
      const to = coda === 2 && lands ? 2 : coda === 1 && lands && near <= 1 ? 2 : near <= 1 ? 1 : 0
      if (to) (raise(i, to), raise(j, to))
    }
  }

  const { scheme, families } = endRhymes(verse)
  // An end rhyme always shows, even when it is far away.
  for (const f of families) {
    for (const line of f.lines) {
      const syls = verse.lines[line].syllables
      const last = s.indexOf(syls.at(-1)!)
      for (let k = 0; k < f.syllables; k++) if (k === 0 || !filler(last - k)) raise(last - k, f.syllables > 1 ? 3 : 2)
    }
  }
  const lit = level.filter((x) => x >= 2).length
  return { level, scheme, families, density: s.length ? lit / s.length : 0 }
}

/** Syllables from the last stressed one to the end of the line. */
function tail(syllables: Syllable[]): Syllable[] {
  let i = syllables.length - 1
  while (i > 0 && syllables[i].stress === 0) i--
  // A line that ends on small words ("give it to me") still has to end somewhere: cap at three.
  return syllables.slice(Math.max(i, syllables.length - 3))
}

const same = (a: Syllable[], b: Syllable[]) => a.length === b.length && a.every((x, i) => endsMatch(x, b[i]))

function endRhymes(verse: Verse) {
  const groups: { tail: Syllable[]; lines: number[] }[] = []
  verse.lines.forEach((line, i) => {
    const t = tail(line.syllables)
    const group = groups.find((g) => same(g.tail, t))
    if (group) group.lines.push(i)
    else groups.push({ tail: t, lines: [i] })
  })
  const scheme = new Array<string>(verse.lines.length)
  const letter = (n: number) => (n < 26 ? String.fromCharCode(65 + n) : String.fromCharCode(65 + Math.floor(n / 26) - 1, 65 + (n % 26)))
  const families: RhymeMap['families'] = []
  groups.forEach((g, n) => {
    g.lines.forEach((l) => (scheme[l] = letter(n)))
    if (g.lines.length < 2) return
    // Grow the shared tail to the left while every line still agrees.
    const all = g.lines.map((l) => verse.lines[l].syllables)
    let size = g.tail.length
    while (size < 8 && all.every((x) => x.length > size) && all.every((x) => endsMatch(x.at(-size - 1)!, all[0].at(-size - 1)!))) size++
    while (size > g.tail.length && all.some((x) => x.at(-size)!.stress === 0)) size--
    families.push({
      letter: letter(n),
      lines: g.lines,
      syllables: size,
      tails: all.map((x) => verse.text.slice(verse.words[x.at(-size)!.word].start, x.at(-1)!.end)),
    })
  })
  families.sort((a, b) => b.syllables - a.syllables)
  return { scheme, families }
}

export interface Suggestions {
  phrase: string
  /** The stressed vowels being matched, for the heading. */
  sounds: SoundId[]
  perfect: string[]
  slant: string[]
  /** Words that match the whole phrase, for example "kitchen" for "written". */
  multi: string[]
  /** The pieces to build a multi from: one list for each word of a phrase, or for each syllable of a single word. */
  parts: { text: string; sounds: SoundId[]; words: string[] }[]
}

type Candidate = { word: string; tier: number; syls: ReturnType<typeof syllabify> }
const prepared = new WeakMap<Dictionary, Candidate[]>()

/** Everyday words worth suggesting, already cut into syllables. Worked out once. */
export function candidates(dict: Dictionary): Candidate[] {
  let list = prepared.get(dict)
  if (!list) {
    list = []
    for (const [word, { tier, code }] of dict) {
      if (tier <= 5 && word.length > 1 && !word.includes("'")) list.push({ word, tier, syls: syllabify(decode(code)) })
    }
    prepared.set(dict, list)
  }
  return list
}

/** Words that sound like the end of `phrase`. A rhyming dictionary: it never writes a line. */
export function suggest(phrase: string, pronouncer: Pronouncer, limit = 24): Suggestions | null {
  const words = phrase.match(/[A-Za-z0-9'’]+/g)
  if (!words) return null
  const target = words.flatMap((w, from) => syllabify(pronouncer.lookup(w).phones).map((x) => ({ ...x, text: w, from }))).slice(-4)
  if (!target.length) return null
  const byWord = [...new Set(target.map((t) => t.from))].map((from) => target.filter((t) => t.from === from))
  const pieces = byWord.length > 1 ? byWord : target.map((t) => [t])
  const last = syllabify(pronouncer.lookup(words.at(-1)!).phones)
  let from = last.length - 1
  while (from > 0 && last[from].stress === 0) from--
  const rhymeTail = last.slice(from)
  const skip = new Set(words.map((w) => w.toLowerCase()))

  type Hit = { word: string; score: number }
  const perfect: Hit[] = []
  const slant: Hit[] = []
  const multi: Hit[] = []
  const parts: Hit[][] = pieces.map(() => [])
  for (const { word, tier, syls } of candidates(pronouncer.dict)) {
    if (skip.has(word)) continue
    const n = syls.length
    if (n >= rhymeTail.length) {
      const t = syls.slice(-rhymeTail.length)
      if (t[0].stress > 0 && t.every((x, i) => key(x) === key(rhymeTail[i]) || (reduced(x) && reduced(rhymeTail[i])))) {
        const exact = t.every((x, i) => x.vowel === rhymeTail[i].vowel && x.coda.join() === rhymeTail[i].coda.join() && (i === 0 || x.onset.join() === rhymeTail[i].onset.join()))
        const different = t[0].onset.join() !== rhymeTail[0].onset.join()
        if (exact && different) perfect.push({ word, score: tier })
        else if (!exact) {
          const close = t.reduce((sum, x, i) => sum + codaMatch(x.coda, rhymeTail[i].coda), 0) / t.length
          if (close >= 1) slant.push({ word, score: tier + (2 - close) * 2 })
        }
      }
    }
    // Every vowel has to match and stress has to land in the same place. Close consonants beat far ones.
    const fit = (goal: typeof target) => {
      if (n !== goal.length || !syls.every((x, i) => vowelsMatch(x, goal[i]) && (x.stress === 1) === (goal[i].stress === 1))) return
      const off = syls.reduce((sum, x, i) => sum + (x.vowel === goal[i].vowel ? 0 : 1) + (2 - codaMatch(x.coda, goal[i].coda)), 0)
      return { word, score: tier * 0.5 + off }
    }
    if (target.length > 1) {
      const whole = fit(target)
      if (whole) multi.push(whole)
      pieces.forEach((piece, i) => {
        const t = piece[0]
        if (piece.length > 1) {
          const hit = fit(piece)
          if (hit) parts[i].push(hit)
        } else if (n === 1 && tier <= 2 && key(syls[0]) === key({ ...t, stress: 1 })) parts[i].push({ word, score: tier + (2 - codaMatch(syls[0].coda, t.coda)) })
      })
    }
  }
  const top = (hits: Hit[], n = limit) =>
    hits.sort((a, b) => a.score - b.score || a.word.length - b.word.length || (a.word < b.word ? -1 : 1)).slice(0, n).map((h) => h.word)
  return {
    phrase,
    sounds: target.map(colorOf),
    perfect: top(perfect),
    slant: top(slant),
    multi: top(multi),
    parts: parts.map((hits, i) => ({ text: byWord.length > 1 ? pieces[i][0].text : '', sounds: pieces[i].map(colorOf), words: top(hits) })),
  }
}
