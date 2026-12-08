// Discord: the application's Interactions Endpoint URL points here (no gateway connection, nothing runs between
// requests). Every request is signed by Discord with Ed25519 and checked against the application's public key; the
// first reply must come within 3 seconds. Replies are ephemeral: only the player who asked sees them.
// https://docs.discord.com/developers/interactions/receiving-and-responding

import { command, press } from './core.js'
import { langOf, t } from './texts.js'
import { hexBytes } from './util.js'

const EPHEMERAL = 1 << 6
const SUPPRESS_EMBEDS = 1 << 2
const COMMANDS = new Set(['help', 'import', 'me', 'export', 'undo', 'unlink', 'forget'])

export async function verify(request, body, publicKey) {
  const sig = request.headers.get('X-Signature-Ed25519'), ts = request.headers.get('X-Signature-Timestamp')
  if (!sig || !ts || !publicKey || !/^[0-9a-f]{128}$/i.test(sig)) return false
  try {
    const key = await crypto.subtle.importKey('raw', hexBytes(publicKey), { name: 'Ed25519' }, false, ['verify'])
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, hexBytes(sig), new TextEncoder().encode(ts + body))
  } catch {
    return false
  }
}

const json = (x) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json' } })

/** buttons in rows of five (Discord's action rows) */
function rows(buttons) {
  const out = []
  for (let i = 0; i < buttons.length && out.length < 5; i += 5)
    out.push({ type: 1, components: buttons.slice(i, i + 5).map((b) => ({ type: 2, style: b.danger ? 4 : 2, custom_id: b.id, label: b.label.slice(0, 80) })) })
  return out
}

/** a reply as an interaction response: a new message (type 4) or, for a button's press, the same message changed (7) */
function respond(reply, update) {
  const data = { content: reply.text.slice(0, 2000), flags: EPHEMERAL | SUPPRESS_EMBEDS, components: reply.buttons ? rows(reply.buttons) : [], allowed_mentions: { parse: [] } }
  if (!reply.file) return json({ type: update ? 7 : 4, data })
  const form = new FormData()
  form.append('payload_json', JSON.stringify({ type: 4, data: { ...data, attachments: [{ id: 0, filename: reply.file.name }] } }))
  form.append('files[0]', new Blob([reply.file.bytes], { type: 'application/gzip' }), reply.file.name)
  return new Response(form)
}

export async function discord(request, env) {
  const body = await request.text()
  if (!(await verify(request, body, env.DISCORD_PUBLIC_KEY))) return new Response('bad signature', { status: 401 })
  const i = JSON.parse(body)
  if (i.type === 1) return json({ type: 1 })
  const user = i.member?.user ?? i.user
  const lang = langOf(i.locale)
  if (!user) return respond({ text: t(lang).unknown })
  const who = {
    platform: 'discord', uid: String(user.id), name: user.username ?? '', lang,
    // Discord shows a timestamp in each reader's own time zone
    when: (ms) => `<t:${Math.floor(ms / 1000)}:f>`,
  }
  const now = Date.now()
  try {
    if (i.type === 2) {
      const name = i.data?.name
      if (!COMMANDS.has(name)) return respond({ text: t(lang).unknown })
      const arg = i.data?.options?.find((o) => o.name === 'code')?.value
      return respond(await command(name, who, env, now, arg))
    }
    if (i.type === 3) return respond(await press(String(i.data?.custom_id ?? ''), who, env, now), true)
  } catch (e) {
    console.error(e)
    return respond({ text: lang === 'ru' ? 'Что-то пошло не так. Можно попробовать ещё раз.' : 'Something went wrong. Please try again.' })
  }
  return respond({ text: t(lang).unknown })
}
