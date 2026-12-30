import { stepTime } from '../engine/flow'
import { barSeconds, type Score } from '../song'
import { countIn, playBar } from './beats'
import { mumble } from './voice'

export interface Take {
  id: string
  pcm: Float32Array<ArrayBuffer>
  rate: number
  /** Seconds from the first sample to the top of the verse, delays the computer reports included. */
  lead: number
  bars: number
  bpm: number
  made: number
}

export interface Position {
  bar: number
  /** Seconds into the bar. */
  into: number
  /** Beats left of the count-in, or 0. */
  count: number
}

interface Placed {
  bar: number
  at: number
  length: number
}

interface Mix {
  beat: number
  voice: number
  take: number
}

/** The outputs one performance plays into. The same code runs live and for a mixdown. */
function desk(ctx: BaseAudioContext, mix: Mix) {
  const out = ctx.createGain()
  const squash = ctx.createDynamicsCompressor()
  squash.threshold.value = -14
  squash.ratio.value = 4
  squash.attack.value = 0.004
  squash.release.value = 0.16
  const top = ctx.createGain()
  top.gain.value = 0.9
  out.connect(squash).connect(top).connect(ctx.destination)
  const channel = (level: number) => {
    const g = ctx.createGain()
    g.gain.value = level
    g.connect(out)
    return g
  }
  const voice = channel(mix.voice)
  const echo = ctx.createDelay(1)
  echo.delayTime.value = 0.13
  const wet = ctx.createGain()
  wet.gain.value = 0.14
  voice.connect(echo).connect(wet).connect(out)
  return { out, beat: channel(mix.beat), voice, take: channel(mix.take) }
}

type Desk = ReturnType<typeof desk>

function scheduleBar(ctx: BaseAudioContext, d: Desk, score: Score, index: number, at: number, withVoice: boolean) {
  const { beat, bpm, swing } = score.song
  playBar(ctx, d.beat, beat, index, at, bpm, swing)
  const line = score.verse.lines[index]
  const bar = score.bars[index]
  if (!withVoice || !line) return
  const times = bar.at.map((step) => stepTime(step, bar.steps, bpm, swing))
  let rhyme = line.syllables.length - 1
  while (rhyme > 0 && line.syllables[rhyme].stress === 0) rhyme--
  line.syllables.forEach((s, i) => {
    mumble(ctx, d.voice, s, {
      at: at + times[i],
      room: (times[i + 1] ?? barSeconds(bpm)) - times[i],
      through: i / line.syllables.length,
      lands: i === rhyme,
    })
  })
}

function startTake(ctx: BaseAudioContext, d: Desk, take: Take, verseStart: number) {
  const buffer = ctx.createBuffer(1, take.pcm.length, take.rate)
  buffer.copyToChannel(take.pcm, 0)
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.connect(d.take)
  const at = verseStart - take.lead
  if (at >= ctx.currentTime) src.start(at)
  else src.start(ctx.currentTime, ctx.currentTime - at)
}

export class Player {
  private ctx: AudioContext | null = null
  private desk: Desk | null = null
  private timer = 0
  private placed: Placed[] = []
  private next = { bar: 0, at: 0 }
  private countFrom: { at: number; beat: number } | null = null
  private finish: (() => void) | null = null
  private mic: { stream: MediaStream; node: AudioWorkletNode; source: MediaStreamAudioSourceNode } | null = null

  get playing() {
    return this.timer !== 0
  }

  private async wake(): Promise<AudioContext> {
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' })
    if (this.ctx.state !== 'running') await this.ctx.resume()
    return this.ctx
  }

  /** What the listener hears now, or null when stopped. */
  position(): Position | null {
    if (!this.ctx || !this.playing) return null
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0)
    if (this.countFrom && now < this.next.at && this.placed.every((p) => now < p.at)) {
      const beats = Math.floor((now - this.countFrom.at) / this.countFrom.beat)
      return { bar: this.placed[0]?.bar ?? 0, into: 0, count: Math.max(1, Math.min(4, 4 - beats)) }
    }
    const here = this.placed.findLast((p) => now >= p.at)
    return here ? { bar: here.bar, into: Math.min(now - here.at, here.length), count: 0 } : null
  }

  /** `score` is read again before every bar, so edits made while it plays are heard on the next one. */
  async play(score: () => Score, options: { from?: number; to?: number; loop?: boolean; voice?: boolean; take?: Take; count?: boolean; onEnd?: () => void }) {
    const ctx = await this.wake()
    this.stop()
    const d = desk(ctx, { beat: options.take ? 0.62 : 0.7, voice: 0.5, take: 1.25 })
    this.desk = d
    const from = options.from ?? 0
    let at = ctx.currentTime + 0.08
    if (options.count) {
      const bpm = score().song.bpm
      countIn(ctx, d.beat, at, bpm)
      this.countFrom = { at, beat: 60 / bpm }
      at += barSeconds(bpm)
    } else this.countFrom = null
    const start = at
    this.next = { bar: from, at }
    if (options.take) startTake(ctx, d, options.take, at)
    this.finish = options.onEnd ?? null

    const tick = () => {
      while (this.next.at < ctx.currentTime + 0.35) {
        const s = score()
        const to = Math.min(options.to ?? Infinity, s.bars.length)
        if (this.next.bar >= to) {
          if (!options.loop || to <= from) {
            if (ctx.currentTime >= this.next.at + 0.25) this.stop()
            return
          }
          this.next.bar = from
        }
        scheduleBar(ctx, d, s, this.next.bar, this.next.at, options.voice ?? true)
        const length = barSeconds(s.song.bpm)
        this.placed.push({ bar: this.next.bar, at: this.next.at, length })
        this.placed = this.placed.slice(-4)
        this.next = { bar: this.next.bar + 1, at: this.next.at + length }
      }
    }
    this.timer = window.setInterval(tick, 60)
    tick()
    return start
  }

  stop() {
    if (!this.playing) return
    clearInterval(this.timer)
    this.timer = 0
    this.placed = []
    this.countFrom = null
    if (this.desk && this.ctx) {
      const { out } = this.desk
      out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.012)
      setTimeout(() => out.disconnect(), 120)
    }
    this.desk = null
    const finish = this.finish
    this.finish = null
    finish?.()
  }

  /** Counts in, records the verse once over the beat, and resolves with the take, or null if it was cut short. */
  async record(score: Score): Promise<Take | null> {
    const ctx = await this.wake()
    const stream = await navigator.mediaDevices.getUserMedia({
      // The browser's call clean-up would chew up a vocal and add its own delay.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    })
    await ctx.audioWorklet.addModule('/recorder-worklet.js')
    const source = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, 'recorder', { numberOfOutputs: 0 })
    const blocks: { at: number; samples: Float32Array }[] = []
    node.port.onmessage = (e) => blocks.push(e.data)
    source.connect(node)
    this.mic = { stream, node, source }

    const length = score.bars.length * barSeconds(score.song.bpm)
    let start = 0
    await new Promise<void>((resolve, reject) => {
      this.play(() => score, { voice: false, count: true, onEnd: resolve }).then((at) => (start = at ?? 0), reject)
    })
    const ended = ctx.currentTime
    this.releaseMic()
    if (!blocks.length || ended < start + Math.min(length, 2) * 0.9) return null

    const first = blocks[0].at
    const pcm = new Float32Array(blocks.reduce((n, b) => n + b.samples.length, 0))
    let at = 0
    for (const b of blocks) (pcm.set(b.samples, at), (at += b.samples.length))
    const input = stream.getAudioTracks()[0]?.getSettings() as { latency?: number } | undefined
    const delay = (ctx.outputLatency || 0) + (ctx.baseLatency || 0) + (input?.latency ?? 0.01)
    // Keep a quarter second before the top, for a pickup.
    const cut = Math.max(0, Math.round((start - first + delay - 0.25) * ctx.sampleRate))
    return {
      id: Math.random().toString(36).slice(2),
      pcm: pcm.slice(cut),
      rate: ctx.sampleRate,
      lead: start - first + delay - cut / ctx.sampleRate,
      bars: score.bars.length,
      bpm: score.song.bpm,
      made: Date.now(),
    }
  }

  private releaseMic() {
    if (!this.mic) return
    this.mic.source.disconnect()
    this.mic.node.port.onmessage = null
    this.mic.stream.getTracks().forEach((t) => t.stop())
    this.mic = null
  }
}

/** Renders the verse to a stereo WAV, faster than real time. */
export async function mixdown(score: Score, options: { voice: boolean; take?: Take }): Promise<AudioBuffer> {
  const bar = barSeconds(score.song.bpm)
  const ctx = new OfflineAudioContext(2, Math.ceil((score.bars.length * bar + 1.2) * 44100), 44100)
  const d = desk(ctx, { beat: options.take ? 0.62 : 0.7, voice: 0.5, take: 1.25 })
  const start = 0.3
  for (let i = 0; i < score.bars.length; i++) scheduleBar(ctx, d, score, i, start + i * bar, options.voice)
  if (options.take) startTake(ctx, d, options.take, start)
  return ctx.startRendering()
}

export function toWav(buffer: AudioBuffer): Blob {
  const channels = buffer.numberOfChannels
  const frames = buffer.length
  const view = new DataView(new ArrayBuffer(44 + frames * channels * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + frames * channels * 2, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, buffer.sampleRate, true)
  view.setUint32(28, buffer.sampleRate * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, frames * channels * 2, true)
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c))
  let at = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++, at += 2) view.setInt16(at, Math.max(-1, Math.min(1, data[c][i])) * 32767, true)
  }
  return new Blob([view], { type: 'audio/wav' })
}
