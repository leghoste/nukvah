// The bot's commands, the same in Discord and Telegram. Each returns a reply: { text, buttons?, file? }, where text
// uses the markup of texts.js, a button is { id, label, danger? } (id comes back as the button's press) and a file
// is { name, bytes }. discord.js and telegram.js turn replies into their platform's messages.

import * as store from './store.js'
import { counts, t } from './texts.js'
import { day, normCode } from './util.js'

/** the bot's page on the site for this platform (what it keeps and why), linked from /help only */
export const legalUrl = (env, platform) => `${env.SITE}#/bot/${platform}`

const MISS_WINDOW = 10 * 60 * 1000
const MISS_LIMIT = 12

/** names the player chose (devices, accounts) without the characters the markup uses */
export const plain = (s) => String(s ?? '').replace(/[*`[\]\\<>]/g, '').slice(0, 64)

/**
 * @param {string} cmd  help | import | me | export | undo | unlink | forget
 * @param {{ platform: 'discord' | 'telegram', uid: string, name: string, lang: 'ru' | 'en', when: (ms: number) => string }} who
 */
export async function command(cmd, who, env, now, arg) {
  const L = t(who.lang)
  const db = env.DB
  const legal = legalUrl(env, who.platform)
  if (cmd === 'help' || cmd === 'start') return { text: L.help(who.platform, legal) }
  if (cmd === 'import') {
    const code = normCode(arg)
    if (!code) return { text: L.badCode }
    if (!(await store.hit(db, `code:${who.platform}:${who.uid}`, MISS_LIMIT, MISS_WINDOW, now))) return { text: L.tooMany }
    const r = await store.claim(db, code, { platform: who.platform, uid: who.uid, name: plain(who.name) }, now)
    if (!r) return { text: L.noCode }
    const lines = [L.got(r.head.counts)]
    if (r.created) lines.push(L.gotFirst(legal))
    if (r.joined) lines.push(L.joined)
    if (r.moved) lines.push(L.moved)
    if (r.device) lines.push(L.remembered)
    return { text: lines.join('\n\n') }
  }
  const profile = await store.accountProfile(db, who.platform, who.uid)
  if (!profile) return { text: cmd === 'forget' ? L.forgotten : L.empty }
  if (cmd === 'me') {
    await store.touch(db, profile, now)
    const [cur, prev, accounts, devices] = await Promise.all([store.copyOf(db, profile, 0), store.copyOf(db, profile, 1), store.accountsOf(db, profile), store.devicesOf(db, profile)])
    const lines = [L.profile]
    if (cur) lines.push(L.dataFrom(who.when(cur.got), plain(cur.head.site)), counts(cur.head.counts, who.lang))
    lines.push('', `${L.accounts}: ${accounts.map((a) => `${a.platform === 'discord' ? 'Discord' : 'Telegram'} ${plain(a.name) || a.uid}`).join(', ')}`)
    lines.push(devices.length ? `${L.devices}: ${devices.map((d) => `${plain(d.label) || L.unknownDevice} (${L.sentOn(day(d.pushed, who.lang))})`).join(', ')}` : L.noDevices)
    if (prev && now - prev.got < store.UNDO_TTL) lines.push('', L.previous(day(prev.got, who.lang), day(cur ? cur.got + store.UNDO_TTL : now, who.lang)))
    return { text: lines.join('\n') }
  }
  if (cmd === 'export') {
    const [cur, bytes] = await Promise.all([store.copyOf(db, profile, 0), store.fullOf(db, profile, 0)])
    if (!cur || !bytes) return { text: L.empty }
    await store.touch(db, profile, now)
    return { text: L.exportText, file: { name: `nukvah-${new Date(cur.got).toISOString().slice(0, 10)}.json.gz`, bytes } }
  }
  if (cmd === 'undo') {
    if (!(await store.undo(db, profile, now))) return { text: L.noPrevious }
    return { text: L.undone((await store.copyOf(db, profile, 0))?.head.counts) }
  }
  if (cmd === 'unlink') {
    await store.touch(db, profile, now)
    const devices = await store.devicesOf(db, profile)
    if (!devices.length) return { text: L.noDevices }
    return {
      text: L.unlinkPick,
      buttons: devices.slice(0, 20).map((d) => ({ id: `unlink:${d.hash.slice(0, 16)}`, label: `${plain(d.label) || L.unknownDevice} · ${day(d.pushed, who.lang)}`.slice(0, 64) })),
    }
  }
  if (cmd === 'forget') return { text: L.forgetAsk, buttons: [{ id: 'forget:yes', label: L.forgetYes, danger: true }, { id: 'forget:no', label: L.cancel }] }
  return { text: L.unknown }
}

/** a press on one of the buttons above; the reply replaces the message the button was on */
export async function press(id, who, env, now) {
  const L = t(who.lang)
  const db = env.DB
  if (id === 'forget:no') return { text: L.kept }
  const profile = await store.accountProfile(db, who.platform, who.uid)
  if (id === 'forget:yes') {
    if (profile) await store.forget(db, profile)
    return { text: L.forgotten }
  }
  if (id.startsWith('unlink:') && profile) {
    const d = (await store.devicesOf(db, profile)).find((x) => x.hash.startsWith(id.slice(7)))
    if (!d || !(await store.unlink(db, profile, d.hash))) return { text: L.unlinkGone }
    return { text: L.unlinked(plain(d.label) || L.unknownDevice) }
  }
  return { text: L.empty }
}

