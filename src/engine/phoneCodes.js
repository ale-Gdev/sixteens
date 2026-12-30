// The CMU dictionary's sounds, one character each. Shared by the build script and the app.
export const VOWELS = ['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']
export const CONSONANTS = [
  'B', 'CH', 'D', 'DH', 'F', 'G', 'HH', 'JH', 'K', 'L', 'M', 'N',
  'NG', 'P', 'R', 'S', 'SH', 'T', 'TH', 'V', 'W', 'Y', 'Z', 'ZH',
]

const all = [...CONSONANTS, ...VOWELS.flatMap((v) => [`${v}0`, `${v}1`, `${v}2`])]

/** @type {Record<string, string>} phone, for example "AY1", to its character */
export const PHONE_CODES = Object.fromEntries(all.map((p, i) => [p, String.fromCharCode(48 + i)]))

/** @type {Record<string, string>} character back to its phone */
export const CODE_PHONES = Object.fromEntries(all.map((p, i) => [String.fromCharCode(48 + i), p]))
