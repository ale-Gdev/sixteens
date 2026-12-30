import type { SoundId } from '../engine/rhyme'

/** One highlighter per sound. Neighbouring sounds get distant colors. */
const HUE: Record<SoundId, number> = {
  AY: 95, OW: 150, IH: 28, EH: 245, IY: 200, AE: 335, EY: 300, AA: 62, UW: 275, AH: 80, AW: 178, ER: 122, OY: 5,
}
const CHROMA: Partial<Record<SoundId, number>> = { AH: 0.045 }

export const ink = (sound: SoundId) => `oklch(0.87 ${CHROMA[sound] ?? 0.125} ${HUE[sound]})`
