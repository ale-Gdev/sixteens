const made = new WeakMap<BaseAudioContext, AudioBuffer>()

/** Two seconds of white noise. The same every time, so a mixdown sounds like the preview. */
export function noise(ctx: BaseAudioContext): AudioBuffer {
  let buffer = made.get(ctx)
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let seed = 16161
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      data[i] = seed / 2 ** 31
    }
    made.set(ctx, buffer)
  }
  return buffer
}
