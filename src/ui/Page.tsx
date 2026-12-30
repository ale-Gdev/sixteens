import { useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import { colorOf } from '../engine/rhyme'
import type { Score } from '../song'
import { ink } from './colors'

interface Props {
  text: string
  score: Score | null
  /** Syllable being heard, counted through the whole verse. */
  now: number
  focusRow: number
  onChange: (text: string) => void
  onCaret: (caret: { row: number; from: number; to: number }) => void
}

/** The notebook page: a plain text box with the highlighting drawn behind it. */
export function Page({ text, score, now, focusRow, onChange, onCaret }: Props) {
  const box = useRef<HTMLTextAreaElement>(null)
  const report = () => {
    const el = box.current
    if (!el) return
    const row = el.value.slice(0, el.selectionStart).split('\n').length - 1
    onCaret({ row, from: el.selectionStart, to: el.selectionEnd })
  }

  const rows = useMemo(() => {
    const byRow = new Map(score?.verse.lines.map((l) => [l.row, l]))
    const index = new Map(score?.verse.syllables.map((s, i) => [s, i]))
    let offset = 0
    return text.split('\n').map((raw, row) => {
      const start = offset
      offset += raw.length + 1
      const line = byRow.get(row)
      if (!line || !score) return { row, parts: [{ text: raw || '​', syllable: -1, level: 0, color: '' }], letter: '', color: '', count: 0, full: false }
      const parts: { text: string; syllable: number; level: number; color: string }[] = []
      let at = start
      for (const s of line.syllables) {
        if (s.start > at) parts.push({ text: text.slice(at, s.start), syllable: -1, level: 0, color: '' })
        const i = index.get(s)!
        parts.push({ text: text.slice(s.start, s.end), syllable: i, level: score.rhymes.level[i], color: ink(colorOf(s)) })
        at = s.end
      }
      if (at < start + raw.length) parts.push({ text: text.slice(at, start + raw.length), syllable: -1, level: 0, color: '' })
      const letter = score.rhymes.scheme[line.index]
      const shared = score.rhymes.families.some((f) => f.letter === letter)
      const stressed = line.syllables.findLast((s) => s.stress > 0) ?? line.syllables.at(-1)!
      return { row, parts, letter, color: shared ? ink(colorOf(stressed)) : '', count: line.syllables.length, full: score.bars[line.index].overfull }
    })
  }, [text, score])

  return (
    <div className="page">
      <div className="behind" aria-hidden="true">
        {rows.map((r) => (
          <div key={r.row} className={`row${r.row === focusRow ? ' focus' : ''}`}>
            {r.letter && (
              <span className="scheme" style={r.color ? { background: r.color } : undefined}>
                {r.letter}
              </span>
            )}
            {r.parts.map((p, i): ReactNode =>
              p.syllable < 0 ? (
                p.text
              ) : (
                <span key={i} className={`syl l${p.level}${p.syllable === now ? ' now' : ''}`} style={{ '--ink': p.color } as CSSProperties}>
                  {p.text}
                </span>
              ),
            )}
            {r.count > 0 && <span className={`count${r.full ? ' full' : ''}`}>{r.count}</span>}
          </div>
        ))}
      </div>
      <textarea
        ref={box}
        aria-label="Your verse. One line is one bar."
        value={text}
        spellCheck={false}
        autoCapitalize="sentences"
        autoCorrect="off"
        maxLength={6000}
        placeholder="Write a bar. One line is one bar."
        onChange={(e) => {
          onChange(e.target.value)
          report()
        }}
        onSelect={report}
      />
    </div>
  )
}
