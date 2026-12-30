import type { Pronouncer, Source } from './dictionary'

export interface Syllable {
  /** Position in the whole verse text. */
  start: number
  end: number
  text: string
  onset: string[]
  /** CMU vowel without its stress digit. */
  vowel: string
  coda: string[]
  /** 1 primary, 2 secondary, 0 none. Small words like "the" and "to" are always 0. */
  stress: 0 | 1 | 2
  line: number
  word: number
  /** Last syllable of its word. */
  closes: boolean
}

export interface Word {
  text: string
  start: number
  end: number
  source: Source
  small: boolean
  /** Followed by punctuation, so a natural place to breathe. */
  pause: boolean
  syllables: Syllable[]
}

export interface Line {
  index: number
  /** Row in the editor, counting blank lines. */
  row: number
  text: string
  start: number
  words: Word[]
  syllables: Syllable[]
}

export interface Verse {
  text: string
  lines: Line[]
  words: Word[]
  syllables: Syllable[]
}

const WORD = /[A-Za-z0-9][A-Za-z0-9'’]*|['’][A-Za-z][A-Za-z'’]*/g

const SMALL = new Set(
  `a an the and or but nor so if as at by for from in into of off on onto out over to up with than that this these those
   i i'm i'll i've i'd me my you your you're he his him she her it it's its we our us they them their is am are was were be been
   do does did has have had can could will would should shall may might must just not no there then when what who which how why
   till til where cause 'cause cuz em 'em ya gon`.split(/\s+/),
)

const STOPS = 'P T K B D G'.split(' ')
const LEGAL_PAIRS = new Set(
  `P L|P R|B L|B R|T R|D R|K L|K R|G L|G R|F L|F R|TH R|SH R|S L|S M|S N|S P|S T|S K|S W|T W|K W|D W|HH Y|K Y|M Y|B Y|P Y|F Y|V Y`.split('|'),
)

/** How many of the consonants between two vowels start the second syllable. */
function onsetLength(cluster: string[]): number {
  if (cluster.length === 0) return 0
  const last = cluster.at(-1)!
  if (last === 'NG') return 0
  if (cluster.length === 1) return 1
  const pair = cluster.slice(-2).join(' ')
  if (!LEGAL_PAIRS.has(pair)) return 1
  const three = cluster.slice(-3)
  if (three.length === 3 && three[0] === 'S' && STOPS.includes(three[1]) && 'L R W'.includes(three[2])) return 3
  return 2
}

interface Sound {
  onset: string[]
  vowel: string
  stress: 0 | 1 | 2
  coda: string[]
}

export function syllabify(phones: string[]): Sound[] {
  const at = phones.flatMap((x, i) => (/\d$/.test(x) ? [i] : []))
  let from = 0
  return at.map((v, k) => {
    const onset = phones.slice(from, v)
    const next = at[k + 1] ?? phones.length
    const cluster = phones.slice(v + 1, next)
    const take = k + 1 < at.length ? onsetLength(cluster) : 0
    from = next - take
    return {
      onset,
      vowel: phones[v].slice(0, -1),
      stress: Number(phones[v].at(-1)) as 0 | 1 | 2,
      coda: cluster.slice(0, cluster.length - take),
    }
  })
}

const DIGRAPHS = /^(th|sh|ch|ph|wh|ck|gh|ng|qu)/

/** Cuts a written word into n pieces that roughly match its spoken syllables. */
export function splitSpelling(word: string, n: number): string[] {
  if (n <= 1 || word.length < 2) return [word]
  const lower = word.toLowerCase()
  let groups = [...lower.matchAll(/(?<!q)[aeiou]+y?|(?<!^)y+/g)].map((m) => ({ from: m.index, to: m.index + m[0].length }))
  // A final silent e, or the e of -es and -ed, is only a syllable when the count says so.
  while (groups.length > n) {
    const last = groups.at(-1)!
    if (/^e(s|d)?$/.test(lower.slice(last.from)) && groups.length > 1) groups = groups.slice(0, -1)
    else {
      // Otherwise drop a silent e in the middle ("someone", "lately"), else merge the closest pair.
      const silent = groups.findIndex((g, i) => i > 0 && lower.slice(g.from, g.to) === 'e')
      groups.splice(silent > 0 ? silent : groups.length - 1, 1)
    }
  }
  while (groups.length < n) {
    // "idea", "cruel": two sounds share one run of vowels.
    const wide = groups.findIndex((g) => g.to - g.from > 1)
    if (wide < 0) break
    const g = groups[wide]
    groups.splice(wide, 1, { from: g.from, to: g.from + 1 }, { from: g.from + 1, to: g.to })
  }
  if (groups.length !== n) {
    const size = word.length / n
    return Array.from({ length: n }, (_, i) => word.slice(Math.round(i * size), Math.round((i + 1) * size))).filter(Boolean)
  }
  const cuts = groups.slice(0, -1).map((g, i) => {
    const gap = lower.slice(g.to, groups[i + 1].from)
    if (gap.length <= 1) return g.to
    const first = gap.match(DIGRAPHS)?.[0].length ?? 1
    return first === gap.length ? g.to : g.to + first
  })
  return [0, ...cuts].map((c, i) => word.slice(c, cuts[i] ?? word.length))
}

export function readVerse(text: string, pronouncer: Pronouncer): Verse {
  const verse: Verse = { text, lines: [], words: [], syllables: [] }
  let offset = 0
  text.split('\n').forEach((raw, row) => {
    const start = offset
    offset += raw.length + 1
    const found = [...raw.matchAll(WORD)]
    // [Hook], [Verse 2] and # notes label a song. They are not said.
    if (!found.length || /^\s*(\[.*\]|#.*)\s*$/.test(raw)) return
    const line: Line = { index: verse.lines.length, row, text: raw, start, words: [], syllables: [] }
    for (const m of found) {
      const { phones, source } = pronouncer.lookup(m[0])
      const sounds = syllabify(phones)
      const small = SMALL.has(m[0].toLowerCase().replace(/’/g, "'"))
      const pieces = splitSpelling(m[0], sounds.length)
      const word: Word = {
        text: m[0],
        start: start + m.index,
        end: start + m.index + m[0].length,
        source,
        small,
        pause: /^[,.;:!?–—-]/.test(raw.slice(m.index + m[0].length)),
        syllables: [],
      }
      let at = word.start
      sounds.forEach((s, i) => {
        const piece = pieces[i] ?? ''
        word.syllables.push({
          ...s,
          stress: small && sounds.length === 1 ? 0 : s.stress,
          text: piece || '·',
          start: at,
          end: i === sounds.length - 1 ? word.end : at + piece.length,
          line: line.index,
          word: verse.words.length,
          closes: i === sounds.length - 1,
        })
        at += piece.length
      })
      line.words.push(word)
      line.syllables.push(...word.syllables)
      verse.words.push(word)
    }
    verse.lines.push(line)
    verse.syllables.push(...line.syllables)
  })
  return verse
}
