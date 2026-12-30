import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Pronouncer, guessPhones, unpack } from '../src/engine/dictionary'
import { moveSyllable, placeLine, stepTime } from '../src/engine/flow'
import { mapRhymes, suggest } from '../src/engine/rhyme'
import { readVerse, splitSpelling } from '../src/engine/verse'

const dict = unpack(readFileSync('public/dict/words.txt', 'utf8'))
unpack(readFileSync('public/dict/names.txt', 'utf8'), dict)
const say = new Pronouncer(dict)
const read = (text: string) => readVerse(text, say)
const count = (text: string) => read(text).syllables.length

describe('dictionary', () => {
  it('unpacks every entry', () => {
    expect(dict.size).toBeGreaterThan(120_000)
    expect(say.lookup('kitchen').phones.join(' ')).toBe('K IH1 CH AH0 N')
    expect(say.lookup('Brooklyn').source).toBe('dictionary')
  })
  it('hears dropped letters, slang, contractions and compounds', () => {
    expect(say.lookup("switchin'").phones.at(-1)).toBe('N')
    expect(say.lookup('switchin').source).toBe('rule')
    expect(say.lookup('finna').source).toBe('slang')
    expect(say.lookup('hitta').phones.at(-1)).toBe('AH0')
    expect(say.lookup("night's").phones.at(-1)).toBe('S')
    expect(count('notepad')).toBe(2)
    expect(count('wordplay')).toBe(2)
  })
  it('reads curly quotes the same as straight ones', () => {
    expect(say.lookup('don’t').phones).toEqual(say.lookup("don't").phones)
  })
  it('says numbers the way people do', () => {
    expect(count('808')).toBe(3)
    expect(count('16')).toBe(2)
    expect(count('911')).toBe(4)
    expect(count('1999')).toBe(5)
  })
  it('marks what it does not know as a guess, and takes a respelling', () => {
    expect(say.lookup('zxqvorb').source).toBe('guess')
    const mine = new Pronouncer(dict, { zxqvorb: 'zeke orb' })
    expect(mine.lookup('zxqvorb')).toMatchObject({ source: 'yours', phones: ['Z', 'IY1', 'K', 'AO1', 'R', 'B'] })
  })
  it('always finds at least one syllable in a guess', () => {
    for (const w of ['brr', 'psst', 'x', 'skrrt', 'yeee', 'qwop']) expect(guessPhones(w).some((x) => /\d$/.test(x))).toBe(true)
  })
})

describe('reading a verse', () => {
  it('skips labels and blank lines but keeps their rows', () => {
    const v = read('[Verse 1]\nfirst line\n\nsecond line')
    expect(v.lines.map((l) => l.row)).toEqual([1, 3])
  })
  it('gives each syllable its own stretch of the text, in order', () => {
    const text = "Notes app full of verses that I never finished,\nain't it"
    const v = read(text)
    let at = 0
    for (const s of v.syllables) {
      expect(s.start).toBeGreaterThanOrEqual(at)
      expect(s.end).toBeGreaterThanOrEqual(s.start)
      at = s.end
    }
    for (const w of v.words) {
      expect(w.syllables.map((s) => text.slice(s.start, s.end)).join('')).toBe(w.text)
    }
  })
  it('cuts spellings where the syllables fall', () => {
    expect(splitSpelling('kitchen', 2)).toEqual(['kit', 'chen'])
    expect(splitSpelling('never', 2)).toEqual(['ne', 'ver'])
    expect(splitSpelling('ladder', 2)).toEqual(['lad', 'der'])
    expect(splitSpelling('minutes', 2)).toEqual(['mi', 'nutes'])
    expect(splitSpelling('finished', 2)).toEqual(['fi', 'nished'])
    expect(splitSpelling('time', 1)).toEqual(['time'])
    expect(splitSpelling('idea', 3).join('')).toBe('idea')
    expect(splitSpelling('someone', 2).join('')).toBe('someone')
  })
  it('never loses letters, whatever the word', () => {
    let n = 0
    for (const word of dict.keys()) {
      if (n++ % 25) continue
      const v = read(word)
      expect(v.words.flatMap((w) => w.syllables.map((s) => word.slice(s.start, s.end))).join('')).toBe(word)
    }
  })
})

describe('rhymes', () => {
  const verse = [
    'Wrote this in the kitchen with the lights low',
    'Fridge hum in the key of a slight glow',
    'Mama sleeping so I whisper what the mic knows',
    'Every line a ladder, I just climb it till the night goes',
  ].join('\n')

  it('hears a multi at the end of four lines', () => {
    const map = mapRhymes(read(verse))
    expect(map.scheme).toEqual(['A', 'A', 'A', 'A'])
    expect(map.families[0].tails).toEqual(['lights low', 'slight glow', 'mic knows', 'night goes'])
    expect(map.families[0].syllables).toBe(2)
  })
  it('separates schemes', () => {
    expect(mapRhymes(read('I got the time\nI got the rhyme\nyou never move\nyou never prove')).scheme.join('')).toBe('AABB')
    expect(mapRhymes(read('give it back\nin the night\nin the black\nin the light')).scheme.join('')).toBe('ABAB')
  })
  it('keeps "for" apart from "fall"', () => {
    expect(mapRhymes(read('kick in the door\nback to the wall')).scheme.join('')).toBe('AB')
  })
  it('does not light up a verse with no rhymes, or a repeated word', () => {
    expect(mapRhymes(read('the dog ran home')).density).toBe(0)
    const map = mapRhymes(read('money\nmoney'))
    expect(map.families.length).toBe(1)
  })
  it('finds an internal multi', () => {
    const v = read('stay in the kitchen, whip up a mission')
    const map = mapRhymes(v)
    const lit = v.syllables.filter((_, i) => map.level[i] === 3).map((s) => v.words[s.word].text)
    expect(new Set(lit)).toEqual(new Set(['kitchen', 'mission']))
  })
  it('follows a four-syllable chain and leaves the small words plain', () => {
    const v = read('verses that I never finished\nkept a weathered image\nhad to test the limit\nfelt in seven minutes')
    const map = mapRhymes(v)
    expect(map.families[0]).toMatchObject({ syllables: 4, tails: ['never finished', 'weathered image', 'test the limit', 'seven minutes'] })
    const the = v.syllables.findIndex((s) => v.words[s.word].text === 'the')
    expect(map.level[the]).toBe(0)
  })
  it('copes with an empty page', () => {
    expect(mapRhymes(read('')).scheme).toEqual([])
  })
})

describe('suggestions', () => {
  it('finds perfect rhymes, common words first', () => {
    const s = suggest('night', say)!
    expect(s.perfect).toContain('light')
    expect(s.perfect).not.toContain('knight') // same sound, not a rhyme
    expect(s.perfect.indexOf('light')).toBeLessThan(10)
  })
  it('finds multis and the parts to build one', () => {
    const s = suggest('never finished', say)!
    expect(s.sounds).toEqual(['EH', 'ER', 'IH', 'AH'])
    expect(s.parts.map((p) => p.text)).toEqual(['never', 'finished']) // a phrase comes apart word by word
    expect(s.parts[0].words).toContain('clever')
    expect(s.parts[1].words).toContain('image')
    expect(suggest('finished', say)!.parts.map((p) => p.sounds)).toEqual([['IH'], ['AH']]) // one word, sound by sound
    expect(suggest('kitchen', say)!.multi).toContain('mission')
  })
  it('handles nonsense', () => {
    expect(suggest('...', say)).toBeNull()
    expect(suggest('zxqvorb', say)).not.toBeNull()
  })
})

describe('flow', () => {
  const place = (text: string, pocket: Parameters<typeof placeLine>[1] = 'straight') => placeLine(read(text).lines[0], pocket)

  it('keeps syllables in order and inside the bar, at every length', () => {
    for (let n = 1; n <= 30; n++) {
      for (const pocket of ['straight', 'offbeat', 'triplet'] as const) {
        const bar = place(Array(n).fill('go').join(' '), pocket)
        if (bar.overfull) continue
        expect(bar.at.length).toBe(n)
        bar.at.forEach((x, i) => expect(x).toBeGreaterThan(i ? bar.at[i - 1] : -1))
        expect(bar.at.at(-1)).toBeLessThan(bar.steps)
      }
    }
  })
  it('lands the rhyme on beat four', () => {
    const bar = place('Wrote this in the kitchen with the lights low')
    expect(bar.at.at(-1)).toBe(12)
  })
  it('doubles the grid when a line is full, and says when even that is too much', () => {
    expect(place(Array(20).fill('go').join(' ')).steps).toBe(32)
    expect(place(Array(40).fill('go').join(' ')).overfull).toBe(true)
  })
  it('pushes neighbours out of the way', () => {
    const bar = { steps: 16, at: [0, 2, 4, 6], overfull: false }
    expect(moveSyllable(bar, 1, 5).at).toEqual([0, 5, 6, 7])
    expect(moveSyllable(bar, 2, 0).at).toEqual([0, 1, 2, 6])
    expect(moveSyllable(bar, 3, 99).at).toEqual([0, 2, 4, 15])
  })
  it('times steps, with and without swing', () => {
    expect(stepTime(4, 16, 120)).toBeCloseTo(0.5)
    expect(stepTime(3, 12, 120)).toBeCloseTo(0.5)
    expect(stepTime(1, 16, 120, 0.5)).toBeGreaterThan(stepTime(1, 16, 120))
    expect(stepTime(2, 16, 120, 0.5)).toBeCloseTo(stepTime(2, 16, 120))
    expect(stepTime(8, 32, 120)).toBeCloseTo(0.5)
  })
})
