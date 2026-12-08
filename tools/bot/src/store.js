// What the bot keeps, in D1 (migrations/0001_init.sql): profiles, the messenger accounts and devices that reach
// them, the copies players sent and the codes waiting to be taken. Every write that changes more than one row goes
// in one batch, which D1 runs as a transaction.

import { newId } from './util.js'

/** D1 rows are at most 2,000,000 bytes: the full data is cut into parts below that */
export const PART = 1_900_000
/** a push carries at most this much full data (gzipped), as a transfer box */
export const MAX_BODY = 4 * 1024 * 1024
/** and a head of at most this much JSON */
export const MAX_HEAD = 256 * 1024
/** a code waits this long for a bot */
export const INBOX_TTL = 10 * 60 * 1000
/** the previous copy stays this long for /undo */
export const UNDO_TTL = 7 * 24 * 3600 * 1000
/** a profile with no push and no command for this long is deleted */
export const IDLE_TTL = 365 * 24 * 3600 * 1000

const bytes = (x) => (x instanceof Uint8Array ? x : new Uint8Array(x))

function cut(body) {
  const b = bytes(body)
  const out = []
  for (let i = 0; i < b.length; i += PART) out.push(b.subarray(i, Math.min(b.length, i + PART)))
  return out.length ? out : [new Uint8Array(0)]
}

/** the profile an account reaches, or null */
export async function accountProfile(db, platform, uid) {
  return (await db.prepare('SELECT profile FROM account WHERE platform = ? AND uid = ?').bind(platform, String(uid)).first())?.profile ?? null
}

export async function deviceProfile(db, hash) {
  return (await db.prepare('SELECT profile FROM device WHERE hash = ?').bind(hash).first())?.profile ?? null
}

/** a copy's head and when it came: slot 0 is the current one, 1 the one before */
export async function copyOf(db, profile, slot = 0) {
  const row = await db.prepare('SELECT got, head, size FROM copy WHERE profile = ? AND slot = ?').bind(profile, slot).first()
  if (!row) return null
  return { got: row.got, size: row.size, head: JSON.parse(row.head) }
}

/** the full data of a copy (the site's transfer payload, gzipped) */
export async function fullOf(db, profile, slot = 0) {
  const { results } = await db.prepare('SELECT data FROM copy_part WHERE profile = ? AND slot = ? ORDER BY n').bind(profile, slot).all()
  if (!results.length) return null
  const parts = results.map((r) => bytes(r.data))
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let i = 0
  for (const p of parts) { out.set(p, i); i += p.length }
  return out
}

export async function accountsOf(db, profile) {
  return (await db.prepare('SELECT platform, uid, name, added FROM account WHERE profile = ? ORDER BY added').bind(profile).all()).results
}

export async function devicesOf(db, profile) {
  return (await db.prepare('SELECT hash, label, added, pushed FROM device WHERE profile = ? ORDER BY pushed DESC').bind(profile).all()).results
}

/** statements that make `head` + `body` the profile's current copy; the current one becomes the previous */
function writeCopy(db, profile, head, body, now) {
  const parts = cut(body)
  return [
    db.prepare('DELETE FROM copy WHERE profile = ? AND slot = 1').bind(profile),
    db.prepare('UPDATE copy SET slot = 1 WHERE profile = ? AND slot = 0').bind(profile),
    db.prepare('INSERT INTO copy (profile, slot, got, head, size, parts) VALUES (?, 0, ?, ?, ?, ?)').bind(profile, now, JSON.stringify(head), bytes(body).length, parts.length),
    ...parts.map((p, n) => db.prepare('INSERT INTO copy_part (profile, slot, n, data) VALUES (?, 0, ?, ?)').bind(profile, n, p)),
    db.prepare('UPDATE profile SET seen = ? WHERE id = ?').bind(now, profile),
  ]
}

/** a push from the site waiting for its code */
export async function putInbox(db, { code, head, body, device = '', label = '' }, now) {
  const parts = cut(body)
  await db.batch([
    db.prepare('DELETE FROM inbox WHERE exp <= ?').bind(now),
    db.prepare('INSERT INTO inbox (code, exp, head, device, label, size, parts) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(code, now + INBOX_TTL, JSON.stringify(head), device, label, bytes(body).length, parts.length),
    ...parts.map((p, n) => db.prepare('INSERT INTO inbox_part (code, n, data) VALUES (?, ?, ?)').bind(code, n, p)),
  ])
  return now + INBOX_TTL
}

export async function inboxTaken(db, code, now) {
  return !(await db.prepare('SELECT 1 AS x FROM inbox WHERE code = ? AND exp > ?').bind(code, now).first())
}

/**
 * A player gives a code to a bot: what waits under it becomes the current copy of the account's profile.
 * - account and device both new: a new profile with both
 * - only the account known: its profile; the device joins it
 * - only the device known: its profile; the account joins it (one push then serves both messengers)
 * - both known, different profiles: the account's profile wins and the device moves to it
 * Returns null when no code like that waits (taken, expired, never there).
 */
export async function claim(db, code, { platform, uid, name }, now) {
  const box = await db.prepare('SELECT head, device, label FROM inbox WHERE code = ? AND exp > ?').bind(code, now).first()
  if (!box) return null
  const { results } = await db.prepare('SELECT data FROM inbox_part WHERE code = ? ORDER BY n').bind(code).all()
  const parts = results.map((r) => bytes(r.data))
  const body = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let i = 0
  for (const p of parts) { body.set(p, i); i += p.length }
  const mine = await accountProfile(db, platform, uid)
  const dev = box.device ? await deviceProfile(db, box.device) : null
  const profile = mine ?? dev ?? newId()
  const created = !mine && !dev
  const stmts = []
  if (created) stmts.push(db.prepare('INSERT INTO profile (id, created, seen) VALUES (?, ?, ?)').bind(profile, now, now))
  if (!mine) stmts.push(db.prepare('INSERT INTO account (platform, uid, profile, name, added) VALUES (?, ?, ?, ?, ?)').bind(platform, String(uid), profile, name ?? '', now))
  else stmts.push(db.prepare('UPDATE account SET name = ? WHERE platform = ? AND uid = ?').bind(name ?? '', platform, String(uid)))
  if (box.device) stmts.push(db.prepare('INSERT INTO device (hash, profile, label, added, pushed) VALUES (?, ?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET profile = excluded.profile, label = excluded.label, pushed = excluded.pushed').bind(box.device, profile, box.label, now, now))
  stmts.push(...writeCopy(db, profile, JSON.parse(box.head), body, now))
  stmts.push(db.prepare('DELETE FROM inbox WHERE code = ?').bind(code))
  await db.batch(stmts)
  return { profile, head: JSON.parse(box.head), created, device: !!box.device, joined: !mine && !!dev, moved: !!mine && !!dev && dev !== mine }
}

/** a push from a device the profile knows: the copy is replaced at once. Null when the device is not bound. */
export async function push(db, hash, { head, body, label }, now) {
  const profile = await deviceProfile(db, hash)
  if (!profile) return null
  await db.batch([
    ...writeCopy(db, profile, head, body, now),
    db.prepare('UPDATE device SET pushed = ?, label = ? WHERE hash = ?').bind(now, label ?? '', hash),
  ])
  return { profile }
}

/** /undo: the previous copy becomes the current one (the current is dropped). False when there is none. */
export async function undo(db, profile, now) {
  const prev = await db.prepare('SELECT got FROM copy WHERE profile = ? AND slot = 1').bind(profile).first()
  if (!prev || now - prev.got > UNDO_TTL) return false
  await db.batch([
    db.prepare('DELETE FROM copy WHERE profile = ? AND slot = 0').bind(profile),
    db.prepare('UPDATE copy SET slot = 0 WHERE profile = ? AND slot = 1').bind(profile),
    db.prepare('UPDATE profile SET seen = ? WHERE id = ?').bind(now, profile),
  ])
  return true
}

export async function unlink(db, profile, hash) {
  const r = await db.prepare('DELETE FROM device WHERE profile = ? AND hash = ?').bind(profile, hash).run()
  return (r.meta?.changes ?? 0) > 0
}

/** /forget: the profile and everything under it (accounts, devices, copies) */
export async function forget(db, profile) {
  await db.prepare('DELETE FROM profile WHERE id = ?').bind(profile).run()
}

export async function touch(db, profile, now) {
  await db.prepare('UPDATE profile SET seen = ? WHERE id = ?').bind(now, profile).run()
}

/** a counter: true while `key` has made fewer than `limit` hits in the current window (and counts this one) */
export async function hit(db, key, limit, window, now) {
  const row = await db.prepare('SELECT at, n FROM hits WHERE key = ?').bind(key).first()
  if (!row || now - row.at >= window) {
    await db.prepare('INSERT INTO hits (key, at, n) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET at = excluded.at, n = 1').bind(key, now).run()
    return true
  }
  if (row.n >= limit) return false
  await db.prepare('UPDATE hits SET n = n + 1 WHERE key = ?').bind(key).run()
  return true
}

/** once a day: codes nobody took, previous copies past their 7 days, profiles idle for 12 months, old counters */
export async function sweep(db, now) {
  await db.batch([
    db.prepare('DELETE FROM inbox WHERE exp <= ?').bind(now),
    db.prepare('DELETE FROM copy WHERE slot = 1 AND got <= ?').bind(now - UNDO_TTL),
    db.prepare('DELETE FROM profile WHERE seen <= ?').bind(now - IDLE_TTL),
    db.prepare('DELETE FROM hits WHERE at <= ?').bind(now - 24 * 3600 * 1000),
  ])
}
