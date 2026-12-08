// Small helpers shared by the bot's parts: codes, hashes, bytes, plurals, dates.

/** codes: 8 characters from 31 that cannot be mistaken for each other (no 0/O, 1/I/L), as the site's transfer codes */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const CODE_LENGTH = 8
const LOOKALIKE = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', Р: 'P', С: 'C', Т: 'T', Х: 'X', У: 'Y', З: '3' }

export function newCode() {
  let out = ''
  const top = 256 - (256 % CODE_ALPHABET.length)
  while (out.length < CODE_LENGTH) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < top && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % CODE_ALPHABET.length]
  return out
}

/** what a player typed as a code (case, spaces, dashes and Cyrillic look-alikes forgiven), or null */
export function normCode(input) {
  const s = [...String(input ?? '').toUpperCase()].map((ch) => LOOKALIKE[ch] ?? ch).join('').replace(/[\s\-_.·]/g, '')
  return s.length === CODE_LENGTH && [...s].every((ch) => CODE_ALPHABET.includes(ch)) ? s : null
}
export const showCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`

export function b64url(bytes) {
  let s = ''
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sha256(text) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

export function hexBytes(hex) {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16)
  return out
}

/** a profile id: 16 random bytes */
export const newId = () => b64url(crypto.getRandomValues(new Uint8Array(16)))

export async function gunzipText(bytes) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')))
  return await out.text()
}

/** Russian plural: 1 артефакт, 2 артефакта, 5 артефактов */
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100, b = a % 10
  if (a > 10 && a < 20) return many
  if (b === 1) return one
  if (b >= 2 && b <= 4) return few
  return many
}

const MONTHS = {
  ru: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
}
/** a day in UTC: «8 дек 2026» / "8 Dec 2026" */
export function day(ms, lang) {
  const d = new Date(ms)
  return `${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
