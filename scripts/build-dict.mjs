// Builds the two sound dictionaries the app loads:
//   public/dict/words.txt  everyday English (SCOWL word list), used for lookups and rhyme suggestions
//   public/dict/names.txt  everything else in the CMU dictionary (names, places), lookups only
//
// One entry per line, sorted by spelling. To keep the files small each line is
//   <letters shared with the previous word, base 36><rest of the word> <tier><phones>
// where the tier is a commonness digit (0 = most common, 8 = never suggested) and each phone is one character.
// src/engine/dictionary.ts holds the matching reader.
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { dictionary } from 'cmu-pronouncing-dictionary'
import naughtyWords from 'naughty-words'
import wordlist from 'wordlist-english'
import { PHONE_CODES } from '../src/engine/phoneCodes.js'

const TIERS = [10, 20, 35, 40, 50, 55, 60, 70]

// Words the app reads if you write them, but never suggests as a rhyme.
const QUIET = new Set(naughtyWords.en.map((w) => w.toLowerCase()))
const isQuiet = (w) => QUIET.has(w) || QUIET.has(w.replace(/(es|s|ed|er|ers|ing|in|y)$/, ''))

const tierOf = new Map()
TIERS.forEach((tier, i) => {
  for (const key of [`english/${tier}`, `english/american/${tier}`]) {
    for (const word of wordlist[key] ?? []) {
      const w = word.toLowerCase()
      if (!tierOf.has(w)) tierOf.set(w, i)
    }
  }
})

const encode = (phones) =>
  phones
    .replace(/\s*#.*$/, '') // some entries carry a note such as "# foreign"
    .split(' ')
    .map((p) => {
      const code = PHONE_CODES[p]
      if (!code) throw new Error(`Unknown phone ${p}`)
      return code
    })
    .join('')

const words = []
const names = []
for (const [word, phones] of Object.entries(dictionary)) {
  if (!/^[a-z][a-z']*$/.test(word)) continue // skips alternates like "a(2)" and entries with dots
  const tier = tierOf.get(word)
  if (tier === undefined) names.push([word, 9, encode(phones)])
  else words.push([word, isQuiet(word) ? 8 : tier, encode(phones)])
}

function pack(entries) {
  entries.sort((a, b) => (a[0] < b[0] ? -1 : 1))
  let prev = ''
  return entries
    .map(([word, tier, phones]) => {
      let shared = 0
      while (shared < prev.length && shared < 35 && prev[shared] === word[shared]) shared++
      prev = word
      return `${shared.toString(36)}${word.slice(shared)} ${tier}${phones}`
    })
    .join('\n')
}

mkdirSync('public/dict', { recursive: true })
for (const [name, entries] of [['words', words], ['names', names]]) {
  const text = pack(entries)
  writeFileSync(`public/dict/${name}.txt`, text)
  console.log(`${name}: ${entries.length} entries, ${Math.round(gzipSync(text).length / 1024)} KB gzipped`)
}
