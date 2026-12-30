import { colorOf } from '../engine/rhyme'
import type { Score } from '../song'
import { ink } from './colors'

/** Draws the verse as a picture of the page, 1080 wide, ready to post. */
export async function drawCard(score: Score): Promise<Blob> {
  await Promise.all([document.fonts.load('400 40px "Courier Prime"'), document.fonts.load('800 40px "Archivo Variable"')])
  const W = 1080
  const left = 150
  const right = 60
  const lines = score.verse.lines.slice(0, 16)
  const canvas = document.createElement('canvas')
  const c = canvas.getContext('2d')!

  const font = (size: number) => `400 ${size}px "Courier Prime", monospace`
  let size = 40
  c.font = font(size)
  const widest = Math.max(1, ...lines.map((l) => c.measureText(l.text.trimEnd()).width))
  size = Math.max(20, Math.min(44, (size * (W - left - right)) / widest))
  const top = 190
  // A short verse gets more air, so the page always looks written on.
  const step = Math.round(Math.min(size * 2.5, Math.max(size * 1.9, (1080 - top - 170) / Math.max(1, lines.length))))
  const H = Math.max(1080, top + step * lines.length + 200)
  canvas.width = W
  canvas.height = H

  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, W, H)
  c.strokeStyle = '#cfe0f2'
  c.lineWidth = 2
  for (let y = top + step * 0.28; y < H - 130; y += step) {
    c.beginPath()
    c.moveTo(0, y)
    c.lineTo(W, y)
    c.stroke()
  }
  c.strokeStyle = '#f0a3a0'
  c.beginPath()
  c.moveTo(left - 28, 0)
  c.lineTo(left - 28, H - 130)
  c.stroke()

  c.textBaseline = 'alphabetic'
  c.fillStyle = '#17181c'
  c.font = '800 54px "Archivo Variable", sans-serif'
  c.fillText(score.song.title || 'Untitled', left, 110, W - left - right)

  lines.forEach((line, n) => {
    const y = top + step * n + step * 0.16
    c.font = font(size)
    const first = score.verse.syllables.indexOf(line.syllables[0])
    line.syllables.forEach((s, i) => {
      const level = score.rhymes.level[first + i]
      if (level < 2) return
      const x = left + c.measureText(score.verse.text.slice(line.start, s.start)).width
      const w = c.measureText(score.verse.text.slice(s.start, s.end)).width
      c.fillStyle = ink(colorOf(s))
      c.beginPath()
      c.roundRect(x - 1, y - size * 0.82, w + 2, size * 1.12, 6)
      c.fill()
    })
    c.fillStyle = '#17181c'
    c.fillText(line.text.trimEnd(), left, y)
    c.fillStyle = '#8b93a1'
    c.font = `700 ${Math.round(size * 0.7)}px "Archivo Variable", sans-serif`
    c.fillText(score.rhymes.scheme[n], 58, y)
  })

  c.fillStyle = '#17181c'
  c.fillRect(0, H - 130, W, 130)
  c.fillStyle = '#ffffff'
  c.font = '800 44px "Archivo Variable", sans-serif'
  c.fillText('Sixteens', left, H - 50)
  c.fillStyle = '#a9afbb'
  c.font = '500 30px "Archivo Variable", sans-serif'
  c.textAlign = 'right'
  c.fillText(location.host.startsWith('localhost') ? 'same color, same sound' : location.host, W - right, H - 52)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'))
}

export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
