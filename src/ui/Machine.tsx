import { useRef, useState, type CSSProperties } from 'react'
import { feel } from '../engine/flow'
import { colorOf } from '../engine/rhyme'
import type { Score } from '../song'
import { ink } from './colors'

interface Props {
  score: Score
  bar: number
  /** Syllable of this bar being heard, or -1. */
  now: number
  /** Pad under the playhead, from 0 to 1 through the bar, or -1. */
  head: number
  /** How early or late each syllable of this bar was in the chosen take, in seconds. */
  offsets: (number | null)[] | null
  onBar: (bar: number) => void
  onMove: (index: number, step: number) => void
  onReset: () => void
  moved: boolean
}

/** One bar on sixteen pads. Drag a syllable, or focus it and press the arrow keys. */
export function Machine({ score, bar, now, head, offsets, onBar, onMove, onReset, moved }: Props) {
  const line = score.verse.lines[bar]
  const placed = score.bars[bar]
  const triplet = score.song.pocket === 'triplet'
  const pads = triplet ? 12 : 16
  const perPad = placed ? placed.steps / pads : 1
  const board = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState<number | null>(null)
  const first = score.verse.syllables.indexOf(line?.syllables[0])

  const padAt = (x: number, y: number) => {
    const el = document.elementsFromPoint(x, y).find((e): e is HTMLElement => e instanceof HTMLElement && e.dataset.pad !== undefined)
    return el && board.current?.contains(el) ? Number(el.dataset.pad) : null
  }
  // One row of pads on a wide screen, two rows on a phone. The style sheet picks.
  const spot = (pad: number) => ({ '--col': pad + 1, '--half-col': (pad % (pads / 2)) + 1, '--half-row': Math.floor(pad / (pads / 2)) + 1 })

  return (
    <div className="machine">
      <div className="bar-nav">
        <button type="button" onClick={() => onBar(bar - 1)} disabled={bar <= 0} aria-label="Previous bar">
          ‹
        </button>
        <span className="bar-name">
          {score.bars.length ? (
            <>
              Bar {bar + 1} <i>of {score.bars.length}</i>
            </>
          ) : (
            'Your first bar lands here'
          )}
        </span>
        <button type="button" onClick={() => onBar(bar + 1)} disabled={bar >= score.bars.length - 1} aria-label="Next bar">
          ›
        </button>
        {line && (
          <span className="bar-feel">
            {placed.overfull ? 'Too many syllables for one bar. Break the line in two.' : `${line.syllables.length} syllables, ${feel(line.syllables.length)}`}
          </span>
        )}
        {moved && (
          <button type="button" className="quiet" onClick={onReset}>
            Undo my moves
          </button>
        )}
      </div>
      <div className={`pads${triplet ? ' triplet' : ''}${held !== null ? ' dragging' : ''}`} ref={board}>
        {Array.from({ length: pads }, (_, pad) => {
          const onBeat = pad % (pads / 4) === 0
          const lit = head >= 0 && Math.floor(head * pads) === pad
          return (
            <div key={pad} data-pad={pad} className={`pad${onBeat ? ' beat' : ''}${lit ? ' lit' : ''}`} style={spot(pad) as CSSProperties}>
              {onBeat && <span className="beat-number">{pad / (pads / 4) + 1}</span>}
            </div>
          )
        })}
        {placed?.at.map((step, i) => {
          const pad = Math.floor(step / perPad)
          const s = line.syllables[i]
          const shares = perPad > 1 ? (step % perPad ? ' second' : ' first') : ''
          const off = offsets?.[i]
          return (
            <button
              key={i}
              type="button"
              className={`chip l${score.rhymes.level[first + i]}${s.stress === 1 ? ' strong' : ''}${i === now ? ' now' : ''}${i === held ? ' held' : ''}${shares}`}
              style={{ ...spot(pad), '--ink': ink(colorOf(s)), '--letters': Math.max(3, s.text.length) } as CSSProperties}
              aria-label={`${s.text}, on pad ${pad + 1} of ${pads}. Left and right arrows move it.`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                setHeld(i)
              }}
              onPointerMove={(e) => {
                if (held !== i) return
                const to = padAt(e.clientX, e.clientY)
                if (to !== null && to !== pad) onMove(i, to * perPad)
              }}
              onPointerUp={() => setHeld(null)}
              onPointerCancel={() => setHeld(null)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault()
                onMove(i, step + (e.key === 'ArrowLeft' ? -1 : 1))
              }}
            >
              <span className="chip-text">{s.text}</span>
              {off != null && Math.abs(off) > 0.02 && <span className={`off ${off < 0 ? 'early' : 'late'}`}>{off < 0 ? '◂' : '▸'}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
