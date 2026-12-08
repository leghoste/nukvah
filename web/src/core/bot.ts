// The site's side of the Discord and Telegram bots (tools/bot, a Cloudflare Worker with a D1 database; Max, 8 Dec
// 2026). A push carries a small head (counts, the site's version, the numbers the site computed for the saved teams
// and builds: app/botSummary.ts) and the full data (the transfer payload, gzipped), which the bot keeps as it is.
//
// The first push from a device goes by code: the bot keeps it 10 minutes until a player gives the code to a bot
// (Telegram opens with it by a link; on Discord it is typed into /import). The device's random key travels with it
// and the bot keeps its SHA-256: from then on this device pushes with the key alone, one click.

/** the bot's Worker: the site's default, overridable at build time (VITE_BOT_URL) or in this browser (localStorage botUrl) */
export const BOT_URL: string =
  (typeof localStorage !== 'undefined' && localStorage.getItem('botUrl')) || (import.meta.env?.VITE_BOT_URL as string | undefined) || 'https://nukvah-bot.ghoust4r.workers.dev'
/** the Telegram bot's username (t.me/<name>), empty until the bot exists */
export const BOT_TELEGRAM: string = (import.meta.env?.VITE_BOT_TELEGRAM as string | undefined) || ''
/** the Discord application's id (its install link), empty until the application exists */
export const BOT_DISCORD_APP: string = (import.meta.env?.VITE_BOT_DISCORD_APP as string | undefined) || ''

export const telegramLink = (code: string) => `https://t.me/${BOT_TELEGRAM}?start=${code}`
export const discordInstallLink = () => `https://discord.com/oauth2/authorize?client_id=${BOT_DISCORD_APP}`
export const discordCommand = (code: string) => `/import code:${code.slice(0, 4)}-${code.slice(4)}`

export interface BotCounts { chars: number; weapons: number; arts: number; builds: number; teams: number; tags: number; alchemy: number }
export interface BotHead {
  v: 1
  /** the site's version (the bot says when its numbers were computed on an older one) */
  site: string
  made: number
  counts: BotCounts
  summary?: unknown
}

export type BotFailure = 'network' | 'rate' | 'too-large' | 'unlinked' | 'server' | 'browser'
export class BotError extends Error {
  why: BotFailure
  retry?: number
  constructor(why: BotFailure, retry?: number) { super(why); this.why = why; this.retry = retry }
}

// ---- this device's key ----

const KEY = 'botDevice'
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** this device's key, made on its first push (32 random bytes) */
export function deviceKey(make = true): string | null {
  let k = localStorage.getItem(KEY)
  if (!k && make) { k = b64url(crypto.getRandomValues(new Uint8Array(32))); localStorage.setItem(KEY, k) }
  return k
}
export const forgetDeviceKey = () => localStorage.removeItem(KEY)

/** "Windows · Chrome": what the player sees in /me and /unlink, from the browser's user agent */
export function deviceLabel(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): string {
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : ''
  const br = /YaBrowser/.test(ua) ? 'Yandex' : /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  return [os, br].filter(Boolean).join(' · ')
}

// ---- the push's bytes ----

async function gzip(text: string): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') throw new BotError('browser')
  const out = new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')))
  return new Uint8Array(await out.arrayBuffer())
}

/** 4 bytes of the head's length, the head (JSON), the full data (JSON, gzipped) */
export async function pack(head: BotHead, full: unknown): Promise<Uint8Array> {
  const h = new TextEncoder().encode(JSON.stringify(head))
  const body = await gzip(JSON.stringify(full))
  const out = new Uint8Array(4 + h.length + body.length)
  new DataView(out.buffer).setUint32(0, h.length)
  out.set(h, 4)
  out.set(body, 4 + h.length)
  return out
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let r: Response
  try { r = await fetch(`${BOT_URL}${path}`, { ...init, cache: 'no-store' }) } catch { throw new BotError('network') }
  if (r.ok) return r
  const retry = Number(r.headers.get('Retry-After')) || undefined
  if (r.status === 401) throw new BotError('unlinked')
  if (r.status === 429) throw new BotError('rate', retry)
  if (r.status === 413) throw new BotError('too-large')
  throw new BotError('server')
}

/** a push waiting for its code; `remember` sends this device's key along, so later pushes need no code */
export async function sendByCode(bytes: Uint8Array, remember: boolean): Promise<{ code: string; exp: number }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/octet-stream' }
  if (remember) { headers['X-Device'] = deviceKey()!; headers['X-Device-Label'] = deviceLabel() }
  const r = await call('/api/inbox', { method: 'POST', headers, body: bytes as BodyInit })
  return (await r.json()) as { code: string; exp: number }
}

export async function codeState(code: string): Promise<'waiting' | 'done'> {
  const r = await call(`/api/inbox/${code}`)
  return ((await r.json()) as { state: 'waiting' | 'done' }).state
}

const auth = () => ({ Authorization: `Bearer ${deviceKey(false) ?? ''}` })

/** a push from this (linked) device: the bot's copy is replaced at once */
export async function pushLinked(bytes: Uint8Array): Promise<{ got: number }> {
  if (!deviceKey(false)) throw new BotError('unlinked')
  const r = await call('/api/push', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/octet-stream', 'X-Device-Label': deviceLabel() }, body: bytes as BodyInit })
  return (await r.json()) as { got: number }
}

export interface BotProfile {
  accounts: { platform: 'discord' | 'telegram'; name: string }[]
  got?: number
  site?: string
  counts?: BotCounts
}
/** the profile this device is linked to, or null (never linked, unlinked, or the profile deleted with /forget) */
export async function linkedProfile(): Promise<BotProfile | null> {
  if (!deviceKey(false)) return null
  try {
    return (await (await call('/api/me', { headers: auth() })).json()) as BotProfile
  } catch (e) {
    if (e instanceof BotError && e.why === 'unlinked') return null
    throw e
  }
}

export async function unlinkThisDevice(): Promise<void> {
  if (deviceKey(false)) await call('/api/device', { method: 'DELETE', headers: auth() }).catch(() => {})
  forgetDeviceKey()
}

/** a push that would leave the bot with much less than it has (an empty or half-imported device): worth a second click */
export function shrinks(now: Partial<BotCounts>, bot?: Partial<BotCounts>): boolean {
  if (!bot) return false
  return (['chars', 'arts', 'builds', 'teams'] as const).some((k) => (bot[k] ?? 0) >= 4 && (now[k] ?? 0) < (bot[k] ?? 0) / 2)
}
