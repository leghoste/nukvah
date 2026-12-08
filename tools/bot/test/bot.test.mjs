// The bot end to end, with D1 stood in by Node's SQLite (d1.mjs) and the messengers' requests made here:
// node --test tools/bot/test   (Node 22 or later)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import worker from '../src/index.js'
import { d1 } from './d1.mjs'
import { normCode } from '../src/util.js'
import { toHtml, parse } from '../src/telegram.js'
import { PART } from '../src/store.js'

const SITE = 'https://leghoste.github.io'
const keys = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const PUBLIC = hex(await crypto.subtle.exportKey('raw', keys.publicKey))

function makeEnv() {
  return { DB: d1(), DISCORD_PUBLIC_KEY: PUBLIC, TG_TOKEN: 'tg-token', TG_SECRET: 'tg-secret', SITE: 'https://leghoste.github.io/nukvah/', SITE_ORIGINS: `${SITE},http://localhost:5173` }
}

/** what the site sends: 4 bytes of head length, the head, the gzipped payload */
function pushBody(counts = { chars: 3, weapons: 2, arts: 40, builds: 2, teams: 1 }, payload = { format: 'nukvah-transfer', version: 1 }) {
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, site: '0.18.0', made: 1, counts, summary: { teams: [] } }))
  const body = payload instanceof Uint8Array ? payload : gzipSync(JSON.stringify(payload))
  const out = new Uint8Array(4 + head.length + body.length)
  new DataView(out.buffer).setUint32(0, head.length)
  out.set(head, 4); out.set(body, 4 + head.length)
  return out
}

const DEVICE = 'A'.repeat(43)
async function inbox(env, { device = DEVICE, counts, payload } = {}) {
  const headers = { Origin: SITE, 'Content-Type': 'application/octet-stream', 'X-Device-Label': 'Windows · Chrome' }
  if (device) headers['X-Device'] = device
  const r = await worker.fetch(new Request('https://bot.test/api/inbox', { method: 'POST', headers, body: pushBody(counts, payload) }), env)
  assert.equal(r.status, 201, await r.clone().text())
  return (await r.json()).code
}

async function discord(env, body, { sign = true } = {}) {
  const text = JSON.stringify(body)
  const ts = String(Math.floor(Date.now() / 1000))
  const sig = sign ? hex(await crypto.subtle.sign({ name: 'Ed25519' }, keys.privateKey, new TextEncoder().encode(ts + text))) : '00'.repeat(64)
  return worker.fetch(new Request('https://bot.test/discord', { method: 'POST', headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': ts, 'Content-Type': 'application/json' }, body: text }), env)
}
const dsUser = { id: '111', username: 'maxds' }
const slash = (name, options, locale = 'ru') => ({ type: 2, locale, user: dsUser, data: { name, options } })
const button = (custom_id, locale = 'ru') => ({ type: 3, locale, user: dsUser, data: { custom_id } })

const tgCalls = []
globalThis.fetch = async (url, init) => { tgCalls.push({ url: String(url), init }); return new Response('{"ok":true}') }
async function tg(env, update, secret = 'tg-secret') {
  return worker.fetch(new Request('https://bot.test/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret, 'Content-Type': 'application/json' }, body: JSON.stringify(update) }), env)
}
const tgFrom = { id: 222, username: 'GHOST4R', language_code: 'ru' }
const tgText = (text) => ({ message: { text, from: tgFrom, chat: { id: 222, type: 'private' } } })

test('codes forgive case, dashes and Cyrillic look-alikes', () => {
  assert.equal(normCode('abcd-efgh'), 'ABCDEFGH')
  assert.equal(normCode('АВСD ЕFGН'), 'ABCDEFGH')
  assert.equal(normCode('ABCD-EFG0'), null)
})

test('telegram markup and command parsing', () => {
  assert.equal(toHtml('**a** `b` [c](https://x.y/#/bot/telegram) <i>'), '<b>a</b> <code>b</code> <a href="https://x.y/#/bot/telegram">c</a> &lt;i&gt;')
  assert.deepEqual(parse('/start ABCDEFGH'), { cmd: 'start', arg: 'ABCDEFGH' })
  assert.deepEqual(parse('/me@NukvahBot'), { cmd: 'me', arg: '' })
  assert.deepEqual(parse('abcd-efgh'), { cmd: 'import', arg: 'abcd-efgh' })
  assert.equal(parse('hello'), null)
})

test('discord: signature, ping, empty profile', async () => {
  const env = makeEnv()
  assert.equal((await discord(env, { type: 1 }, { sign: false })).status, 401)
  assert.deepEqual(await (await discord(env, { type: 1 })).json(), { type: 1 })
  const me = await (await discord(env, slash('me'))).json()
  assert.equal(me.type, 4)
  assert.equal(me.data.flags & 64, 64)
  assert.match(me.data.content, /пусто/)
  const help = await (await discord(env, slash('help', undefined, 'en-US'))).json()
  assert.match(help.data.content, /#\/bot\/discord/)
})

test('a push by code makes a profile; the same device then joins a Telegram account to it', async () => {
  const env = makeEnv()
  const code = await inbox(env)
  const status = await (await worker.fetch(new Request(`https://bot.test/api/inbox/${code}`, { headers: { Origin: SITE } }), env)).json()
  assert.equal(status.state, 'waiting')
  const got = await (await discord(env, slash('import', [{ name: 'code', value: code.toLowerCase() }]))).json()
  assert.match(got.data.content, /Данные получены/)
  assert.match(got.data.content, /Артефакты 40/)
  assert.match(got.data.content, /Профиль создан/)
  assert.match(got.data.content, /Устройство запомнено/)
  // a code works once
  const again = await (await discord(env, slash('import', [{ name: 'code', value: code }]))).json()
  assert.match(again.data.content, /Код не найден/)
  assert.equal((await (await worker.fetch(new Request(`https://bot.test/api/inbox/${code}`, { headers: { Origin: SITE } }), env)).json()).state, 'done')

  // the same device sends a code to Telegram: the Telegram account joins the profile
  const code2 = await inbox(env, { counts: { chars: 4, arts: 41 } })
  const r = await (await tg(env, tgText(`/start ${code2}`))).json()
  assert.equal(r.method, 'sendMessage')
  assert.equal(r.parse_mode, 'HTML')
  assert.match(r.text, /<b>Данные получены.<\/b>/)
  assert.match(r.text, /обновляет оба мессенджера/)
  assert.equal(env.DB.count('profile'), 1)
  assert.equal(env.DB.count('account'), 2)

  const me = await (await discord(env, slash('me'))).json()
  assert.match(me.data.content, /Discord maxds, Telegram @GHOST4R/)
  assert.match(me.data.content, /Windows · Chrome/)
  assert.match(me.data.content, /Артефакты 41/)
  assert.match(me.data.content, /Прошлая копия/)
})

test('a linked device pushes without a code; undo brings the previous copy back; /api/me and unlink', async () => {
  const env = makeEnv()
  await discord(env, slash('import', [{ name: 'code', value: await inbox(env) }]))
  const push = (counts, key = DEVICE) => worker.fetch(new Request('https://bot.test/api/push', { method: 'POST', headers: { Origin: SITE, Authorization: `Bearer ${key}` }, body: pushBody(counts) }), env)
  assert.equal((await push({ arts: 0 }, 'B'.repeat(43))).status, 401)
  assert.equal((await push({ arts: 0 })).status, 200)
  let me = await (await worker.fetch(new Request('https://bot.test/api/me', { headers: { Origin: SITE, Authorization: `Bearer ${DEVICE}` } }), env)).json()
  assert.equal(me.counts.arts, 0)
  assert.deepEqual(me.accounts, [{ platform: 'discord', name: 'maxds' }])
  const undo = await (await discord(env, slash('undo'))).json()
  assert.match(undo.data.content, /Артефакты 40/)
  me = await (await worker.fetch(new Request('https://bot.test/api/me', { headers: { Origin: SITE, Authorization: `Bearer ${DEVICE}` } }), env)).json()
  assert.equal(me.counts.arts, 40)
  // only one step back
  assert.match((await (await discord(env, slash('undo'))).json()).data.content, /Прошлой копии нет/)
  // unlink by button
  const list = await (await discord(env, slash('unlink'))).json()
  const id = list.data.components[0].components[0].custom_id
  const done = await (await discord(env, button(id))).json()
  assert.equal(done.type, 7)
  assert.match(done.data.content, /отвязано/)
  assert.equal((await push({ arts: 1 })).status, 401)
})

test('forget deletes everything under the profile', async () => {
  const env = makeEnv()
  await discord(env, slash('import', [{ name: 'code', value: await inbox(env) }]))
  await tg(env, tgText(`/import ${await inbox(env)}`))
  const ask = await (await discord(env, slash('forget'))).json()
  assert.equal(ask.data.components[0].components[0].custom_id, 'forget:yes')
  assert.match((await (await discord(env, button('forget:no'))).json()).data.content, /Ничего не удалено/)
  assert.equal(env.DB.count('profile'), 1)
  assert.match((await (await discord(env, button('forget:yes'))).json()).data.content, /Профиль удалён/)
  for (const table of ['profile', 'account', 'device', 'copy', 'copy_part']) assert.equal(env.DB.count(table), 0, table)
})

test('a large copy is cut into parts and comes back whole in /export', async () => {
  const env = makeEnv()
  const big = new Uint8Array(PART + 300_000)
  crypto.getRandomValues(big.subarray(0, 65536))
  big[0] = 0x1f; big[1] = 0x8b
  await discord(env, slash('import', [{ name: 'code', value: await inbox(env, { payload: big }) }]))
  assert.equal(env.DB.count('copy_part'), 2)
  const r = await discord(env, slash('export'))
  const form = await r.formData()
  const file = form.get('files[0]')
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), big)
  assert.equal(JSON.parse(form.get('payload_json')).data.attachments[0].filename.endsWith('.json.gz'), true)
})

test('telegram: secret, private chats only, export as a document, forget by button', async () => {
  const env = makeEnv()
  assert.equal((await tg(env, tgText('/help'), 'wrong')).status, 403)
  assert.equal(await (await tg(env, { message: { text: '/help', from: tgFrom, chat: { id: -5, type: 'group' } } })).text(), 'ok')
  const help = await (await tg(env, tgText('/help'))).json()
  assert.match(help.text, /#\/bot\/telegram/)
  await tg(env, tgText(await inbox(env)))
  tgCalls.length = 0
  assert.equal(await (await tg(env, tgText('/export'))).text(), 'ok')
  assert.match(tgCalls[0].url, /sendDocument$/)
  const ask = await (await tg(env, tgText('/forget'))).json()
  assert.equal(ask.reply_markup.inline_keyboard[0][0].callback_data, 'forget:yes')
  const done = await (await tg(env, { callback_query: { id: 'q1', data: 'forget:yes', from: tgFrom, message: { message_id: 9, chat: { id: 222 } } } })).json()
  assert.equal(done.method, 'editMessageText')
  assert.match(done.text, /Профиль удалён/)
  assert.equal(env.DB.count('profile'), 0)
})

test('the site API: origin, format, size', async () => {
  const env = makeEnv()
  const post = (headers, body) => worker.fetch(new Request('https://bot.test/api/inbox', { method: 'POST', headers, body }), env)
  assert.equal((await post({ Origin: 'https://evil.example' }, pushBody())).status, 403)
  assert.equal((await post({ Origin: SITE }, new Uint8Array([0, 0, 0, 2, 123, 125]))).status, 400)
  const notGzip = pushBody(undefined, new TextEncoder().encode('x'.repeat(40)))
  assert.equal((await post({ Origin: SITE }, notGzip)).status, 400)
  const pre = await worker.fetch(new Request('https://bot.test/api/push', { method: 'OPTIONS', headers: { Origin: SITE } }), env)
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), SITE)
})
