// What the site calls (core/bot.ts there). Only the site's own pages may: the Origin a browser sends must be one of
// SITE_ORIGINS.
//
//   POST   /api/inbox         a push waiting for a code: the answer is the code (8 characters) and when it expires
//   GET    /api/inbox/<code>  waiting | done (the site's window watches for the bot to take it)
//   POST   /api/push          a push from a linked device (Authorization: Bearer <device key>): replaces the copy
//   GET    /api/me            the linked device's profile: accounts, the copy's date, version and counts
//   DELETE /api/device        the device unlinks itself
//
// A push's body: 4 bytes (big-endian length of the head), the head (JSON: v, site, made, counts, summary), then the
// full data (the site's transfer payload, gzipped), which the bot keeps as it is and never reads.
// The device key travels in X-Device with the first push (the bot keeps only its SHA-256) and in Authorization after.

import * as store from './store.js'
import { plain } from './core.js'
import { newCode, normCode, sha256 } from './util.js'

const PUT_LIMIT = 30
const PUSH_LIMIT = 30
const WINDOW = 10 * 60 * 1000
/** pushes per address, counted in this isolate's memory only (the bot stores no addresses) */
const perAddress = new Map()

function counter(ip, now) {
  let h = perAddress.get(ip)
  if (!h || now - h.at >= WINDOW) {
    if (perAddress.size > 10000) perAddress.clear()
    h = { at: now, n: 0 }
    perAddress.set(ip, h)
  }
  return h
}

class Bad extends Error {
  constructor(status, why) { super(why); this.status = status; this.why = why }
}

const COUNT_KEYS = ['chars', 'weapons', 'arts', 'builds', 'teams', 'tags', 'alchemy']

/** the head as the bot keeps it: only the fields it knows */
export function cleanHead(x) {
  if (!x || typeof x !== 'object' || x.v !== 1) throw new Bad(400, 'head')
  const counts = {}
  for (const k of COUNT_KEYS) counts[k] = Math.max(0, Math.floor(Number(x.counts?.[k]) || 0))
  return {
    v: 1,
    site: String(x.site ?? '').slice(0, 16),
    made: Number(x.made) || 0,
    counts,
    ...(x.summary && typeof x.summary === 'object' ? { summary: x.summary } : {}),
  }
}

export async function readPush(request) {
  const len = Number(request.headers.get('Content-Length') || 0)
  if (len > 4 + store.MAX_HEAD + store.MAX_BODY) throw new Bad(413, 'too-large')
  const buf = new Uint8Array(await request.arrayBuffer())
  if (buf.length < 4) throw new Bad(400, 'empty')
  const n = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(0)
  if (n > store.MAX_HEAD) throw new Bad(413, 'too-large')
  if (4 + n > buf.length) throw new Bad(400, 'format')
  let head
  try { head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + n))) } catch { throw new Bad(400, 'format') }
  const body = buf.slice(4 + n)
  if (body.length > store.MAX_BODY) throw new Bad(413, 'too-large')
  // gzip's magic bytes: the full data is the site's payload, gzipped
  if (body.length < 18 || body[0] !== 0x1f || body[1] !== 0x8b) throw new Bad(400, 'format')
  return { head: cleanHead(head), body }
}

const DEVICE_KEY = /^[A-Za-z0-9_-]{43}$/
async function deviceHash(request, header) {
  const v = request.headers.get(header) ?? ''
  const key = header === 'Authorization' ? v.replace(/^Bearer\s+/i, '') : v
  return DEVICE_KEY.test(key) ? await sha256(key) : null
}
const label = (request) => plain(request.headers.get('X-Device-Label') ?? '').slice(0, 40)

export async function api(request, env, url) {
  const origins = String(env.SITE_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const origin = request.headers.get('Origin') ?? ''
  const allowed = origins.includes(origin)
  const cors = {
    'Access-Control-Allow-Origin': allowed ? origin : origins[0] ?? '',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device, X-Device-Label',
    'Access-Control-Expose-Headers': 'Retry-After',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  }
  const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...cors, ...extra, 'Content-Type': 'application/json' } })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (!allowed) return json({ error: 'origin' }, 403)
  const now = Date.now()
  const path = url.pathname
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  try {
    if (path === '/api/inbox' && request.method === 'POST') {
      const h = counter(ip, now)
      if (h.n >= PUT_LIMIT) return json({ error: 'rate' }, 429, { 'Retry-After': String(Math.ceil((h.at + WINDOW - now) / 1000)) })
      const { head, body } = await readPush(request)
      h.n++
      const device = (await deviceHash(request, 'X-Device')) ?? ''
      for (let tries = 0; ; tries++) {
        const code = newCode()
        try {
          const exp = await store.putInbox(env.DB, { code, head, body, device, label: device ? label(request) : '' }, now)
          return json({ code, exp }, 201)
        } catch (e) {
          // the same code waiting already (one in 8.5·10¹¹): another one
          if (tries >= 2 || !/UNIQUE|constraint/i.test(String(e))) throw e
        }
      }
    }
    const im = /^\/api\/inbox\/([^/]+)$/.exec(path)
    if (im && request.method === 'GET') {
      const code = normCode(decodeURIComponent(im[1]))
      if (!code) return json({ error: 'code' }, 400)
      return json({ state: (await store.inboxTaken(env.DB, code, now)) ? 'done' : 'waiting' })
    }
    const hash = await deviceHash(request, 'Authorization')
    if (path === '/api/push' && request.method === 'POST') {
      if (!hash) return json({ error: 'device' }, 401)
      const profile = await store.deviceProfile(env.DB, hash)
      if (!profile) return json({ error: 'device' }, 401)
      if (!(await store.hit(env.DB, `push:${profile}`, PUSH_LIMIT, 3600 * 1000, now))) return json({ error: 'rate' }, 429, { 'Retry-After': '600' })
      const { head, body } = await readPush(request)
      const r = await store.push(env.DB, hash, { head, body, label: label(request) }, now)
      if (!r) return json({ error: 'device' }, 401)
      return json({ got: now })
    }
    if (path === '/api/me' && request.method === 'GET') {
      const profile = hash && (await store.deviceProfile(env.DB, hash))
      if (!profile) return json({ error: 'device' }, 401)
      const [cur, accounts] = await Promise.all([store.copyOf(env.DB, profile, 0), store.accountsOf(env.DB, profile)])
      return json({
        accounts: accounts.map((a) => ({ platform: a.platform, name: a.name })),
        ...(cur ? { got: cur.got, site: cur.head.site, counts: cur.head.counts } : {}),
      })
    }
    if (path === '/api/device' && request.method === 'DELETE') {
      const profile = hash && (await store.deviceProfile(env.DB, hash))
      if (profile) await store.unlink(env.DB, profile, hash)
      return new Response(null, { status: 204, headers: cors })
    }
    return json({ error: 'not-found' }, 404)
  } catch (e) {
    if (e instanceof Bad) return json({ error: e.why }, e.status)
    console.error(e)
    return json({ error: 'server' }, 500)
  }
}
