import { CODE_PHONES } from './phoneCodes.js'

export interface Entry {
  /** 0 is most common; 8 is never suggested; 9 is a name or a rare word. */
  tier: number
  phones: string[]
}

export type Dictionary = Map<string, { tier: number; code: string }>

/** Reads the packed format written by scripts/build-dict.mjs into `into`. */
export function unpack(text: string, into: Dictionary = new Map()): Dictionary {
  let prev = ''
  for (const line of text.split('\n')) {
    const space = line.indexOf(' ')
    if (space < 0) continue
    const word = prev.slice(0, parseInt(line[0], 36)) + line.slice(1, space)
    prev = word
    into.set(word, { tier: line.charCodeAt(space + 1) - 48, code: line.slice(space + 2) })
  }
  return into
}

export const decode = (code: string): string[] => Array.from(code, (c) => CODE_PHONES[c])

export type Source = 'dictionary' | 'slang' | 'rule' | 'yours' | 'guess'

export interface Lookup {
  phones: string[]
  source: Source
}

const p = (s: string) => s.split(' ')

/** Spoken spellings the CMU dictionary does not have, and a few it says the wrong way for a song. */
const SLANG: Record<string, string[]> = {
  finna: p('F IH1 N AH0'), tryna: p('T R AY1 N AH0'), imma: p('AY1 M AH0'), "i'ma": p('AY1 M AH0'),
  ion: p('AY1 OW0 N'), ya: p('Y AH0'), yuh: p('Y AH1'), lil: p('L IH1 L'), "lil'": p('L IH1 L'),
  bout: p('B AW1 T'), cuz: p('K AH1 Z'), til: p('T IH1 L'), opp: p('AA1 P'), opps: p('AA1 P S'),
  shawty: p('SH AO1 R T IY0'), aint: p('EY1 N T'), gon: p('G AA1 N'), tho: p('DH OW1'),
  homie: p('HH OW1 M IY0'), homies: p('HH OW1 M IY0 Z'), outta: p('AW1 T AH0'), lotta: p('L AA1 T AH0'),
  oughta: p('AO1 T AH0'), woulda: p('W UH1 D AH0'), coulda: p('K UH1 D AH0'), shoulda: p('SH UH1 D AH0'),
  hella: p('HH EH1 L AH0'), ima: p('AY1 M AH0'), yall: p('Y AO1 L'), nah: p('N AA1'), ayy: p('EY1'),
  mic: p('M AY1 K'), mics: p('M AY1 K S'), bass: p('B EY1 S'),
  ay: p('EY1'), skrt: p('S K ER1 T'), whip: p('W IH1 P'), dawg: p('D AO1 G'), ooh: p('UW1'),
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')

function spellNumber(digits: string): string[] {
  const n = Number(digits)
  if (digits.length > 1 && digits[0] === '0') return Array.from(digits, (d) => ONES[+d])
  if (n < 20) return [ONES[n]]
  if (n < 100) return n % 10 ? [TENS[Math.floor(n / 10)], ONES[n % 10]] : [TENS[n / 10]]
  // Said the way people say them out loud: 808 "eight oh eight", 911 "nine eleven", 1999 "nineteen ninety nine".
  if (digits.length === 3) {
    if (digits.endsWith('00')) return [ONES[+digits[0]], 'hundred']
    const rest = +digits.slice(1)
    return [ONES[+digits[0]], ...(rest < 10 ? ['oh', ONES[rest]] : spellNumber(String(rest)))]
  }
  if (digits.length === 4) {
    const rest = +digits.slice(2)
    if (digits.endsWith('000')) return [ONES[+digits[0]], 'thousand']
    return [...spellNumber(digits.slice(0, 2)), ...(rest === 0 ? ['hundred'] : rest < 10 ? ['oh', ONES[rest]] : spellNumber(String(rest)))]
  }
  return Array.from(digits, (d) => ONES[+d])
}

const isVowel = (phone: string) => /\d$/.test(phone)

// Letters to sounds for words nobody has written down yet. Rough on purpose: the app marks these
// words as guesses and lets the writer respell them.
const LETTERS: [RegExp, string][] = [
  [/^tion/, 'SH AH N'], [/^sion/, 'ZH AH N'], [/^igh/, 'AY'], [/^eigh/, 'EY'], [/^ough/, 'AO'], [/^augh/, 'AO'],
  [/^tch/, 'CH'], [/^dge/, 'JH'], [/^sch/, 'S K'], [/^ch/, 'CH'], [/^sh/, 'SH'], [/^th/, 'TH'], [/^ph/, 'F'],
  [/^wh/, 'W'], [/^ck/, 'K'], [/^ng/, 'NG'], [/^qu/, 'K W'], [/^kn/, 'N'], [/^wr/, 'R'], [/^gh/, 'G'],
  [/^ee|^ea|^ie(?=.)/, 'IY'], [/^ie$/, 'IY'], [/^oo/, 'UW'], [/^ou|^ow(?=.)/, 'AW'], [/^ow$/, 'OW'],
  [/^oa/, 'OW'], [/^oi|^oy/, 'OY'], [/^ai|^ay|^ei|^ey(?=.)/, 'EY'], [/^ey$/, 'IY'], [/^au|^aw/, 'AO'],
  [/^ew|^ue/, 'UW'], [/^er|^ir|^ur/, 'ER'], [/^ar/, 'AA R'], [/^or/, 'AO R'],
  [/^a[bcdfgklmnprstvz]e$/, 'EY *'], [/^e[bcdfgklmnprstvz]e$/, 'IY *'], [/^i[bcdfgklmnprstvz]e$/, 'AY *'],
  [/^o[bcdfgklmnprstvz]e$/, 'OW *'], [/^u[bcdfgklmnprstvz]e$/, 'UW *'],
  [/^c(?=[eiy])/, 'S'], [/^g(?=[eiy])/, 'JH'], [/^e$/, ''], [/^y$/, 'IY'], [/^o$/, 'OW'], [/^a$/, 'AH'], [/^i$/, 'IY'], [/^u$/, 'UW'],
  [/^([bdfgklmnprstz])\1/, '='],
]
const SINGLE: Record<string, string> = {
  a: 'AE', b: 'B', c: 'K', d: 'D', e: 'EH', f: 'F', g: 'G', h: 'HH', i: 'IH', j: 'JH', k: 'K', l: 'L', m: 'M', n: 'N',
  o: 'AA', p: 'P', q: 'K', r: 'R', s: 'S', t: 'T', u: 'AH', v: 'V', w: 'W', x: 'K S', y: 'Y', z: 'Z',
}

export function guessPhones(word: string): string[] {
  const out: string[] = []
  let rest = word.toLowerCase().replace(/[^a-z]/g, '')
  while (rest) {
    const rule = LETTERS.find(([re]) => re.test(rest))
    if (!rule) {
      out.push(...SINGLE[rest[0]].split(' '))
      rest = rest.slice(1)
    } else if (rule[1] === '=') {
      rest = rest.slice(1) // a doubled consonant sounds once
    } else {
      const matched = rest.match(rule[0])![0]
      out.push(...rule[1].split(' ').flatMap((x) => (x === '*' ? SINGLE[matched[1]].split(' ') : x ? [x] : [])))
      rest = rest.slice(matched.length)
    }
  }
  let first = true
  const VOWEL = /^[AEIOU]/
  const phones = out.map((x) => {
    if (!VOWEL.test(x)) return x
    const stress = first ? 1 : 0
    first = false
    return x + stress
  })
  return first ? [...phones, 'AH1'] : phones // "brr", "psst": still one beat of sound
}

/** Finds how words sound. Holds the loaded dictionary and the writer's own respellings. */
export class Pronouncer {
  private cache = new Map<string, Lookup>()

  constructor(
    readonly dict: Dictionary,
    private yours: Record<string, string> = {},
  ) {}

  setYours(yours: Record<string, string>) {
    this.yours = yours
    this.cache.clear()
  }

  /** Call after adding entries to `dict`. */
  refresh() {
    this.cache.clear()
  }

  lookup(raw: string): Lookup {
    const word = raw.toLowerCase().replace(/[‘’]/g, "'")
    let hit = this.cache.get(word)
    if (!hit) {
      hit = this.find(word)
      // "hm" and "shh" have no vowel in the dictionary, but they still take up a beat.
      if (!hit.phones.some(isVowel)) hit = { ...hit, phones: [hit.phones[0], 'AH0', ...hit.phones.slice(1)] }
      this.cache.set(word, hit)
    }
    return hit
  }

  private known(word: string): string[] | null {
    if (SLANG[word]) return SLANG[word]
    const entry = this.dict.get(word)
    return entry ? decode(entry.code) : null
  }

  private find(word: string): Lookup {
    const respelled = this.yours[word]
    if (respelled) {
      const phones = respelled.split(/[\s-]+/).filter(Boolean).flatMap((w) => this.known(w) ?? guessPhones(w))
      if (phones.some(isVowel)) return { phones, source: 'yours' }
    }
    if (/^\d+$/.test(word)) {
      return { phones: spellNumber(word).flatMap((w) => this.known(w) ?? guessPhones(w)), source: 'rule' }
    }
    if (SLANG[word]) return { phones: SLANG[word], source: 'slang' }
    const direct = this.known(word)
    if (direct) return { phones: direct, source: 'dictionary' }
    const bare = word.replace(/^'+|'+$/g, '')
    const rule = this.byRule(bare)
    return rule ? { phones: rule, source: 'rule' } : { phones: guessPhones(bare), source: 'guess' }
  }

  private byRule(word: string): string[] | null {
    const direct = this.known(word)
    if (direct) return direct

    // switchin' -> switching with an N
    if (word.endsWith('in')) {
      const ing = this.known(word + 'g')
      if (ing?.at(-1) === 'NG') return [...ing.slice(0, -1), 'N']
    }
    // killa -> killer, playa -> player
    if (word.endsWith('a')) {
      const er = this.known(word.slice(0, -1) + 'er')
      if (er?.at(-1) === 'ER0') return [...er.slice(0, -1), 'AH0']
    }
    // verses' , rappers, city's
    const s = word.match(/^(.+?)'?s$/)
    if (s) {
      const base = this.known(s[1]) ?? (s[1].endsWith('e') ? this.known(s[1].slice(0, -1)) : null)
      if (base) return [...base, ...plural(base.at(-1)!)]
    }
    const ending = word.match(/^(.+)'(d|ll|ve|re|m)$/)
    if (ending) {
      const base = this.known(ending[1])
      const tail = { d: ['D'], ll: ['AH0', 'L'], ve: ['V'], re: ['R'], m: ['M'] }[ending[2]]!
      if (base) return [...base, ...tail]
    }
    return this.compound(word)
  }

  /** notepad, wordplay, freestylin: two known words stuck together. The commonest pair wins. */
  private compound(word: string): string[] | null {
    let best: { cost: number; phones: string[] } | null = null
    for (let i = 3; i <= word.length - 3; i++) {
      const a = this.dict.get(word.slice(0, i))
      const tail = word.slice(i)
      const b = this.dict.get(tail) ?? (tail.endsWith('in') ? this.dict.get(tail + 'g') : undefined)
      if (!a || !b || a.tier > 7 || b.tier > 7) continue
      const cost = a.tier + b.tier
      if (best && cost >= best.cost) continue
      const second = decode(b.code).map((x) => x.replace(/1$/, '2'))
      if (tail.endsWith('in') && !this.dict.has(tail)) second.splice(-1, 1, 'N')
      best = { cost, phones: [...decode(a.code), ...second] }
    }
    return best?.phones ?? null
  }
}

function plural(last: string): string[] {
  if (['S', 'Z', 'SH', 'ZH', 'CH', 'JH'].includes(last)) return ['IH0', 'Z']
  return ['P', 'T', 'K', 'F', 'TH'].includes(last) ? ['S'] : ['Z']
}
