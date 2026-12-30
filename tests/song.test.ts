import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { Pronouncer, unpack } from '../src/engine/dictionary'
import { barSeconds, clean, compile, DEMO, fromLink, moveKey, plannedTimes, toLink, withMove, type Song } from '../src/song'

const say = new Pronouncer(unpack(readFileSync('public/dict/words.txt', 'utf8')))
const song: Song = { ...DEMO, id: 'x', title: 'Tïtle “ok” 🎤', yours: { shawty: 'shore tea' } }
const open = async (s: Song) => fromLink(new URL(await toLink(s, 'https://example.com/')).hash)

it('carries a whole song in a link and back', async () => {
  const moved = withMove(compile(song, say), 0, 9, 14)
  expect(await open(moved)).toEqual({ ...moved, id: expect.any(String) })
})

it('leaves moves for deleted lines out of the link', async () => {
  const stale = { ...song, moves: { [moveKey('a line that is gone', 'straight')]: [0, 1] } }
  expect((await open(stale))!.moves).toEqual({})
})

it('refuses links that are broken, oversized or not ours', async () => {
  for (const hash of ['', '#v=', '#v=zzzz', '#x=1', '#v=' + 'A'.repeat(20_000)]) expect(await fromLink(hash)).toBeNull()
})

it('keeps only what a song can be', () => {
  expect(clean(null)).toBeNull()
  expect(clean({ title: 'no text' })).toBeNull()
  const s = clean({ text: 'hi', bpm: 1e9, swing: 'x', beat: '__proto__', pocket: 7, moves: { a: [1, 'x'], b: [1, 2], c: [99] }, yours: { a: 5, b: 'ok' } })!
  expect(s).toMatchObject({ bpm: 180, swing: 0, beat: 'kitchen', pocket: 'straight', moves: { b: [1, 2] }, yours: { b: 'ok' } })
})

it('keeps a hand-placed syllable until its line changes', () => {
  const moved = withMove(compile(song, say), 0, 9, 14)
  expect(compile(moved, say).bars[0].at.at(-1)).toBe(14)
  const edited = { ...moved, text: moved.text.replace('lights low', 'lights down low') }
  expect(compile(edited, say).bars[0].at.at(-1)).not.toBe(14)
})

it('plans every syllable in rising order, each inside its own bar', () => {
  for (const pocket of ['straight', 'offbeat', 'triplet'] as const) {
    const score = compile({ ...song, pocket }, say)
    const times = plannedTimes(score)
    expect(times.length).toBe(score.verse.syllables.length)
    times.forEach((t, i) => {
      if (i) expect(t).toBeGreaterThan(times[i - 1])
      const bar = score.verse.syllables[i].line
      expect(t).toBeGreaterThanOrEqual(bar * barSeconds(song.bpm))
      expect(t).toBeLessThan((bar + 1) * barSeconds(song.bpm))
    })
  }
})
