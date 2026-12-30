import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { Pronouncer } from '../engine/dictionary'
import { colorOf, SOUNDS, suggest, type SoundId } from '../engine/rhyme'
import type { Score } from '../song'
import { ink } from './colors'

const nameOf = (id: SoundId) => SOUNDS.find((s) => s.id === id)!

function Words({ title, words, sounds = [] }: { title: string; words: string[]; sounds?: SoundId[] }) {
  const [all, setAll] = useState(false)
  if (!words.length) return null
  const shown = all ? words : words.slice(0, 12)
  return (
    <div className="words">
      <h3>
        {sounds.map((id, i) => (
          <i key={i} style={{ background: ink(id) }} />
        ))}
        {title}
      </h3>
      <p>
        {shown.join(', ')}
        {words.length > shown.length && (
          <button type="button" className="quiet" onClick={() => setAll(true)}>
            {words.length - shown.length} more
          </button>
        )}
      </p>
    </div>
  )
}

/** A rhyming dictionary for whatever is under the caret. It finds words. It never writes a line. */
export function Finder({ phrase, pronouncer, version, onRespell }: { phrase: string; pronouncer: Pronouncer; version: number; onRespell: (word: string, as: string) => void }) {
  const [typed, setTyped] = useState('')
  const wanted = useDeferredValue(typed.trim() || phrase)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version changes when the dictionary grows
  const found = useMemo(() => (wanted ? suggest(wanted, pronouncer) : null), [wanted, pronouncer, version])
  const last = wanted.match(/[A-Za-z0-9'’]+/g)?.at(-1) ?? ''
  const [fixing, setFixing] = useState(false)
  useEffect(() => setFixing(false), [wanted])
  const guess = last && pronouncer.lookup(last).source === 'guess'
  const inWords = !!found?.parts[0]?.text
  const pieces = found && found.parts.length > 1 && (
    <details open={inWords || !found.multi.length}>
      <summary>{inWords ? 'Build it word by word' : 'Build it one sound at a time'}</summary>
      {found.parts.map((p, i) => (
        <Words key={i} title={p.text ? `“${p.text}”` : nameOf(p.sounds[0]).name} words={p.words} sounds={p.sounds} />
      ))}
    </details>
  )
  const nothing = found && !found.perfect.length && !found.slant.length && !found.multi.length

  return (
    <section className="card finder">
      <h2>Sounds like</h2>
      <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={phrase || 'type a word or two'} aria-label="Find words that sound like" />
      {found ? (
        <>
          <p className="sounds">
            {found.sounds.map((id, i) => (
              <span key={i} style={{ background: ink(id) }} title={`as in ${nameOf(id).as}`}>
                {nameOf(id).name}
              </span>
            ))}
            <button type="button" className="quiet" onClick={() => setFixing(!fixing)}>
              {guess ? 'This is a guess. Fix it' : 'Said differently?'}
            </button>
          </p>
          {fixing && <Respell word={last} onSave={(as) => (onRespell(last, as), setFixing(false))} />}
          <Words title="Whole phrase" words={found.multi} />
          {inWords && pieces}
          <Words title="Perfect" words={found.perfect} />
          <Words title="Slant" words={found.slant} />
          {nothing && <p className="hint">No common word lands on this one. Try it in pieces.</p>}
          {!inWords && pieces}
        </>
      ) : (
        <p className="hint">Put the cursor on a word, or select a phrase, and its rhymes show up here.</p>
      )}
    </section>
  )
}

function Respell({ word, onSave }: { word: string; onSave: (as: string) => void }) {
  const [as, setAs] = useState('')
  return (
    <form
      className="respell"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(as.trim())
      }}
    >
      <label>
        “{word}” sounds like
        <input value={as} onChange={(e) => setAs(e.target.value)} placeholder="easy words, like: shore tea" maxLength={60} autoFocus />
      </label>
      <button type="submit">Save</button>
    </form>
  )
}

export function Reading({ score }: { score: Score }) {
  const { rhymes, verse } = score
  const best = rhymes.families[0]
  const guesses = [...new Set(verse.words.filter((w) => w.source === 'guess').map((w) => w.text))]
  const used = new Set(verse.syllables.filter((_, i) => rhymes.level[i] >= 2).map(colorOf))
  return (
    <section className="card reading">
      <h2>What it hears</h2>
      {verse.lines.length === 0 ? (
        <p className="hint">Nothing yet. Write a bar.</p>
      ) : (
        <>
          <dl>
            <div>
              <dt>Scheme</dt>
              <dd className="mono">{rhymes.scheme.join('')}</dd>
            </div>
            <div>
              <dt>Syllables that rhyme</dt>
              <dd>{Math.round(rhymes.density * 100)}%</dd>
            </div>
          </dl>
          {best && best.syllables > 1 && (
            <p>
              Your longest chain runs {best.syllables} syllables: <q>{[...new Set(best.tails)].slice(0, 4).join(' / ')}</q>
            </p>
          )}
          {guesses.length > 0 && <p className="hint">Guessing how to say: {guesses.slice(0, 6).join(', ')}. Click the word to fix it.</p>}
        </>
      )}
      <ul className="legend" aria-label="Color key">
        {SOUNDS.filter((s) => used.has(s.id)).map((s) => (
          <li key={s.id}>
            <i style={{ background: ink(s.id) }} />
            {s.name} <span>{s.as}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
