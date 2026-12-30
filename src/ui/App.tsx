import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BEATS, type BeatId } from '../audio/beats'
import { mixdown, Player, toWav, type Position, type Take } from '../audio/player'
import { checkPocket, type Heard } from '../audio/pocket'
import { Pronouncer, unpack } from '../engine/dictionary'
import { stepTime, type Pocket } from '../engine/flow'
import { candidates } from '../engine/rhyme'
import { barSeconds, compile, DEMO, fromLink, loadPages, moveKey, newId, plannedTimes, savePages, toLink, withMove, type Score, type Song } from '../song'
import { drawCard, save } from './card'
import { Finder, Reading } from './Finder'
import { Machine } from './Machine'
import { Page } from './Page'

const POCKETS: { id: Pocket; name: string }[] = [
  { id: 'straight', name: 'On the beat' },
  { id: 'offbeat', name: 'Off the beat' },
  { id: 'triplet', name: 'Triplets' },
]

interface Recorded {
  take: Take
  name: string
  heard: Heard | null
  /** What was on the page when it was recorded. */
  score: Score
}

const demo = (): Song => ({ ...DEMO, id: newId() })
const blank = (): Song => ({ id: newId(), title: '', text: '', beat: 'kitchen', bpm: 88, swing: 0.35, pocket: 'straight', moves: {}, yours: {} })
const fileName = (song: Song, end: string) => `${(song.title || 'verse').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'verse'}${end}`

export function App() {
  const [pages, setPages] = useState<Song[]>(() => {
    const kept = loadPages()
    return kept.length ? kept : [demo()]
  })
  const [openId, setOpenId] = useState(() => pages[0].id)
  const song = pages.find((p) => p.id === openId) ?? pages[0]
  const [shared, setShared] = useState(false)
  const [note, setNote] = useState('')

  const pronouncer = useRef(new Pronouncer(new Map())).current
  const [version, setVersion] = useState(0)
  const [failed, setFailed] = useState(false)

  const [caret, setCaret] = useState({ row: 0, from: 0, to: 0 })
  const [picked, setPicked] = useState<number | null>(null)
  const [voice, setVoice] = useState(true)
  const [loopBar, setLoopBar] = useState(false)
  const [where, setWhere] = useState<Position | null>(null)
  const [mode, setMode] = useState<'stopped' | 'playing' | 'recording'>('stopped')
  const [takes, setTakes] = useState<Recorded[]>([])
  const [openTake, setOpenTake] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const shareBox = useRef<HTMLDialogElement>(null)
  const takesCard = useRef<HTMLElement>(null)

  const player = useRef<Player>(null)
  player.current ??= new Player()

  // ---- Sounds
  const loadSounds = useCallback(async () => {
    setFailed(false)
    try {
      const get = async (name: string) => {
        const res = await fetch(`/dict/${name}.txt`)
        if (!res.ok) throw new Error(String(res.status))
        return res.text()
      }
      unpack(await get('words'), pronouncer.dict)
      pronouncer.refresh()
      setVersion((v) => v + 1)
      setTimeout(() => candidates(pronouncer.dict), 300)
      // Names and rare words are a second file. The app works without them.
      get('names').then((text) => {
        unpack(text, pronouncer.dict)
        pronouncer.refresh()
        setVersion((v) => v + 1)
      }, () => {})
    } catch {
      setFailed(true)
    }
  }, [pronouncer])
  useEffect(() => void loadSounds(), [loadSounds])

  const ready = version > 0
  const score = useMemo(() => {
    if (!ready) return null
    pronouncer.setYours(song.yours)
    return compile(song, pronouncer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version changes when the dictionary grows
  }, [song, version, ready, pronouncer])
  const live = useRef(score)
  live.current = score

  // ---- Pages
  const edit = useCallback((change: Partial<Song>) => setPages((all) => all.map((p) => (p.id === openId ? { ...p, ...change } : p))), [openId])
  useEffect(() => {
    if (shared) return // someone else's verse is not saved until you make it yours
    const t = setTimeout(() => {
      if (!savePages(pages)) setNote('This browser is not letting me save. Copy your words somewhere safe.')
    }, 400)
    return () => clearTimeout(t)
  }, [pages, shared])
  useEffect(() => {
    const open = () =>
      fromLink(location.hash).then((s) => {
        if (!s) return
        setPages((all) => [s, ...all])
        setOpenId(s.id)
        setShared(true)
        history.replaceState(null, '', location.pathname)
      })
    void open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(''), 6000)
    return () => clearTimeout(t)
  }, [note])

  const turnTo = (id: string) => {
    player.current!.stop()
    if (shared) {
      setPages((all) => all.filter((p) => p.id !== openId))
      setShared(false)
    }
    setOpenId(id)
    setTakes([])
    setOpenTake(null)
    setPicked(null)
  }
  const addPage = () => {
    const p = blank()
    setPages((all) => [p, ...all])
    turnTo(p.id)
  }
  const tearOut = () => {
    if (!confirm(`Tear out "${song.title || 'Untitled'}"? This cannot be undone.`)) return
    const rest = pages.filter((p) => p.id !== song.id)
    const next = rest.length ? rest : [blank()]
    setPages(next)
    turnTo(next[0].id)
  }

  // ---- Playing
  const caretBar = useMemo(() => {
    if (!score) return 0
    const at = score.verse.lines.findLastIndex((l) => l.row <= caret.row)
    return Math.max(0, at)
  }, [score, caret.row])
  const count = score?.bars.length ?? 0
  const bar = Math.min(where && !where.count ? where.bar : (picked ?? caretBar), Math.max(0, count - 1))

  useEffect(() => {
    if (mode === 'stopped') {
      setWhere(null)
      return
    }
    let frame = 0
    const look = () => {
      setWhere(player.current!.position())
      frame = requestAnimationFrame(look)
    }
    look()
    return () => cancelAnimationFrame(frame)
  }, [mode])

  const play = useCallback(
    async (take?: Take) => {
      if (!live.current?.bars.length) return
      const from = take ? 0 : loopBar ? bar : (picked ?? 0)
      setMode('playing')
      try {
        await player.current!.play(() => live.current!, {
          from,
          to: loopBar && !take ? bar + 1 : undefined,
          loop: loopBar && !take,
          voice: take ? false : voice,
          take,
          onEnd: () => setMode('stopped'),
        })
      } catch {
        setMode('stopped')
        setNote('The browser would not start the sound. Try again.')
      }
    },
    [bar, loopBar, picked, voice],
  )
  const stop = useCallback(() => player.current!.stop(), [])

  const record = async () => {
    const s = live.current
    if (!s?.bars.length) return
    stop()
    setPicked(null)
    setMode('recording')
    try {
      const take = await player.current!.record(s)
      setMode('stopped')
      if (!take) return
      const heard = checkPocket(take.pcm, take.rate, plannedTimes(s).map((t) => t + take.lead))
      setTakes((all) => [{ take, heard, score: s, name: `Take ${all.length + 1}` }, ...all].slice(0, 6))
      setOpenTake(take.id)
    } catch (e) {
      setMode('stopped')
      player.current!.stop()
      const name = e instanceof DOMException ? e.name : ''
      setNote(name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site, then press Record.' : name === 'NotFoundError' ? 'No microphone found.' : 'Recording did not start. Try again.')
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        if (player.current!.playing) stop()
        else void play()
      } else if (e.key === 'Escape' && player.current!.playing) stop()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [play, stop])

  // On a small screen the takes sit below the page, so bring a new one into view.
  useEffect(() => takesCard.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), [takes])

  // ---- What is under the playhead
  const seconds = barSeconds(song.bpm)
  const sounding = useMemo(() => {
    if (!score || !where || where.count) return -1
    const b = score.bars[where.bar]
    if (!b) return -1
    return b.at.findLastIndex((step) => stepTime(step, b.steps, song.bpm, song.swing) <= where.into + 0.01)
  }, [score, where, song.bpm, song.swing])
  const before = score?.verse.lines[bar] ? score.verse.syllables.indexOf(score.verse.lines[bar].syllables[0]) : 0

  const chosen = takes.find((t) => t.take.id === openTake)
  const sameWords = chosen && chosen.score.song.text === song.text && chosen.score.song.pocket === song.pocket
  const offsets = chosen?.heard && sameWords && score ? chosen.heard.offsets.slice(before, before + (score.bars[bar]?.at.length ?? 0)) : null

  const phrase = useMemo(() => {
    if (caret.to > caret.from) return song.text.slice(caret.from, caret.to).replace(/\s+/g, ' ').trim().split(' ').slice(-4).join(' ')
    const left = song.text.slice(0, caret.from).match(/[\w'’]*$/)?.[0] ?? ''
    const right = song.text.slice(caret.from).match(/^[\w'’]*/)?.[0] ?? ''
    if (left || right) return left + right
    return song.text.slice(0, caret.from).match(/[\w'’]+(?=[^\w'’\n]*$)/)?.[0] ?? ''
  }, [song.text, caret])

  // ---- Out the door
  const link = async () => {
    const url = await toLink(song)
    try {
      await navigator.clipboard.writeText(url)
      setNote('Link copied. The verse is inside the link; nothing was uploaded.')
    } catch {
      prompt('Copy this link:', url)
    }
  }
  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    try {
      await job()
    } catch {
      setNote('That did not work. Try again.')
    }
    setBusy(false)
  }

  const movedKey = score?.verse.lines[bar] ? moveKey(score.verse.lines[bar].text, song.pocket) : ''

  return (
    <div className={`app ${mode}`}>
      <header>
        <h1>Sixteens</h1>
        <p>It hears your rhymes and your flow. It never writes a word for you.</p>
        <nav>
          <select aria-label="Your pages" value={song.id} onChange={(e) => turnTo(e.target.value)}>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title || p.text.split('\n')[0].slice(0, 30) || 'Untitled'}
              </option>
            ))}
          </select>
          <button type="button" onClick={addPage}>
            New page
          </button>
          <button type="button" className="solid" onClick={() => shareBox.current?.showModal()} disabled={!count}>
            Share
          </button>
        </nav>
      </header>

      {shared && (
        <div className="banner">
          Someone sent you this verse. Press play to hear how it is meant to sit.
          <button type="button" onClick={() => setShared(false)}>
            Keep a copy
          </button>
        </div>
      )}
      {failed && (
        <div className="banner">
          The sound dictionary did not load, so nothing can light up yet.
          <button type="button" onClick={loadSounds}>
            Try again
          </button>
        </div>
      )}

      <main>
        <div className="sheet">
          <input className="title" value={song.title} onChange={(e) => edit({ title: e.target.value })} placeholder="Untitled" aria-label="Title" maxLength={80} />
          <Page
            key={song.id}
            text={song.text}
            score={score}
            now={sounding < 0 ? -1 : before + sounding}
            focusRow={score?.verse.lines[bar]?.row ?? -1}
            onChange={(text) => {
              edit({ text })
              setPicked(null)
            }}
            onCaret={(c) => {
              setCaret(c)
              setPicked(null)
            }}
          />
          <button type="button" className="quiet tear" onClick={tearOut}>
            Tear out this page
          </button>
        </div>
        <aside>
          {takes.length > 0 && (
            <section className="card takes" ref={takesCard}>
              <h2>Takes</h2>
              <ul>
                {takes.map((t) => (
                  <li key={t.take.id} className={t.take.id === openTake ? 'open' : ''}>
                    <button type="button" className="name" onClick={() => setOpenTake(t.take.id)}>
                      {t.name}
                    </button>
                    <button type="button" onClick={() => (setOpenTake(t.take.id), void play(t.take))}>
                      Play
                    </button>
                    <button type="button" disabled={busy} onClick={() => run(async () => save(toWav(await mixdown(t.score, { voice: false, take: t.take })), fileName(song, `-${t.name.toLowerCase().replace(' ', '-')}.wav`)))}>
                      Save mix
                    </button>
                    {t.take.id === openTake && <Verdict recorded={t} />}
                  </li>
                ))}
              </ul>
              <p className="hint">Takes stay in this tab. Save the ones you want before you close it.</p>
            </section>
          )}
          {ready ? (
            <>
              <Finder phrase={phrase} pronouncer={pronouncer} version={version} onRespell={(word, as) => {
                const { [word.toLowerCase()]: _, ...rest } = song.yours
                edit({ yours: as ? { ...rest, [word.toLowerCase()]: as } : rest })
              }} />
              {score && <Reading score={score} />}
            </>
          ) : (
            !failed && <section className="card"><p className="hint">Loading 48,000 words and how they sound…</p></section>
          )}
          <p className="hint">
            <a href="https://github.com/ale-Gdev/sixteens">Code</a> · <a href="/credits.txt">Credits</a>
          </p>
        </aside>
      </main>

      <footer>
        {score && (
          <Machine
            score={score}
            bar={bar}
            now={sounding}
            head={where && !where.count ? where.into / seconds : -1}
            offsets={offsets}
            onBar={(b) => {
              setPicked(b)
              if (mode === 'playing') stop()
            }}
            onMove={(i, step) => edit({ moves: withMove(score, bar, i, step).moves })}
            onReset={() => {
              const { [movedKey]: _, ...rest } = song.moves
              edit({ moves: rest })
            }}
            moved={movedKey in song.moves}
          />
        )}
        <div className="transport">
          {mode === 'stopped' ? (
            <button type="button" className="go" onClick={() => play()} disabled={!count}>
              Play
            </button>
          ) : (
            <button type="button" className="go" onClick={stop}>
              Stop
            </button>
          )}
          <button type="button" className="rec" onClick={record} disabled={!count || mode === 'recording'}>
            {mode === 'recording' ? (where?.count ? `In ${where.count}` : 'Recording') : 'Record'}
          </button>
          <div className="settings">
            <label className="check">
              <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> Mumble my flow
            </label>
            <label className="check">
              <input type="checkbox" checked={loopBar} onChange={(e) => setLoopBar(e.target.checked)} /> Loop this bar
            </label>
            <label>
              Flow
              <select value={song.pocket} onChange={(e) => edit({ pocket: e.target.value as Pocket })}>
                {POCKETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Beat
              <select
                title={BEATS.find((b) => b.id === song.beat)!.about}
                value={song.beat}
                onChange={(e) => {
                  const b = BEATS.find((x) => x.id === (e.target.value as BeatId))!
                  edit({ beat: b.id, bpm: b.bpm, swing: b.swing })
                }}
              >
                {BEATS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                Tempo <b>{song.bpm}</b>
              </span>
              <input type="range" min={60} max={150} value={song.bpm} onChange={(e) => edit({ bpm: +e.target.value })} />
            </label>
            {song.pocket !== 'triplet' && (
              <label>
                Swing
                <input type="range" min={0} max={0.6} step={0.05} value={song.swing} onChange={(e) => edit({ swing: +e.target.value })} />
              </label>
            )}
          </div>
        </div>
      </footer>

      <dialog ref={shareBox} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <div className="share">
          <h2>Send it out</h2>
          <button type="button" onClick={link}>
            Copy a link <span>opens with your words, your beat and your flow</span>
          </button>
          <button type="button" disabled={busy || !score} onClick={() => run(async () => save(await drawCard(score!), fileName(song, '.png')))}>
            Save a picture <span>the page, highlighted</span>
          </button>
          <button type="button" disabled={busy || !score} onClick={() => run(async () => save(toWav(await mixdown(score!, { voice: true })), fileName(song, '-mumble.wav')))}>
            Save the mumble <span>your flow on the beat, as a WAV</span>
          </button>
          <p className="hint">Your words and takes stay in this browser. A link carries the verse inside the link itself, so anyone who has it can read it.</p>
          <form method="dialog">
            <button type="submit" className="quiet">
              Close
            </button>
          </form>
        </div>
      </dialog>
      <div className="note" role="status">
        {note}
      </div>
    </div>
  )
}

/** Plain words for a pocket check. */
function Verdict({ recorded }: { recorded: Recorded }) {
  const { heard, score } = recorded
  if (!heard) return <p className="verdict">I could not hear clear syllables in this one. Get closer to the mic, and use headphones so the beat stays out of it.</p>
  const ms = Math.round(heard.spread * 1000)
  const grade = ms <= 22 ? 'Locked in' : ms <= 38 ? 'Tight' : ms <= 60 ? 'Loose' : 'All over the place'
  const worst = heard.offsets
    .map((off, i) => ({ off: off ?? 0, at: score.verse.syllables[i].word, word: score.verse.words[score.verse.syllables[i].word].text }))
    .filter((x) => Math.abs(x.off) > 0.045)
    .sort((a, b) => Math.abs(b.off) - Math.abs(a.off))
    .filter((x, i, all) => all.findIndex((y) => y.at === x.at) === i) // a long word is named once
    .slice(0, 3)
  return (
    <div className="verdict">
      <p>
        <b>{grade}.</b> Your syllables land within about {ms} ms of the grid. I caught {Math.round(heard.found * 100)}% of them.
      </p>
      {worst.length > 0 && <p>{worst.map((w) => `“${w.word}” was ${w.off < 0 ? 'early' : 'late'}`).join(', ')}.</p>}
    </div>
  )
}
