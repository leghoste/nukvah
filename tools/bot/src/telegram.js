// Telegram: the bot's webhook points here (setWebhook with a secret_token, scripts/setup-telegram.mjs); Telegram
// sends the token back in a header with every update. The bot answers in private chats only, mostly by returning
// the Bot API call in the webhook's own response (no extra request); a file needs a request of its own.
// https://core.telegram.org/bots/api#making-requests-when-getting-updates

import { command, press } from './core.js'
import { langOf, t } from './texts.js'
import { day, normCode } from './util.js'

const COMMANDS = new Set(['start', 'help', 'import', 'me', 'export', 'undo', 'unlink', 'forget'])

/** the markup of texts.js as Telegram's HTML */
export function toHtml(md) {
  let s = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, a, u) => `<a href="${u.replace(/"/g, '&quot;')}">${a}</a>`)
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  return s
}

const keyboard = (buttons) => ({ inline_keyboard: (buttons ?? []).map((b) => [{ text: b.label, callback_data: b.id.slice(0, 64) }]) })

const call = (env, method, body) => fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/${method}`, body instanceof FormData ? { method: 'POST', body } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

const reply = (x) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json' } })
const ok = () => new Response('ok')

/** "/start ABCDEFGH", "/import@NukvahBot ABCD-EFGH", or a bare code pasted on its own */
export function parse(text) {
  const m = /^\/([a-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(text.trim())
  if (m) return { cmd: m[1].toLowerCase(), arg: (m[2] ?? '').trim() }
  if (normCode(text)) return { cmd: 'import', arg: text }
  return null
}

export async function telegram(request, env) {
  if (!env.TG_SECRET || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TG_SECRET) return new Response('forbidden', { status: 403 })
  const u = await request.json()
  const now = Date.now()
  if (u.message?.text !== undefined) {
    const m = u.message, from = m.from ?? {}
    const lang = langOf(from.language_code)
    if (m.chat?.type !== 'private') return ok()
    const who = { platform: 'telegram', uid: String(from.id), name: from.username ? `@${from.username}` : (from.first_name ?? ''), lang, when: (ms) => day(ms, lang) }
    const p = parse(m.text)
    let r
    try {
      if (!p || !COMMANDS.has(p.cmd)) r = { text: t(lang).unknown }
      // a deep link t.me/<bot>?start=<code> arrives as "/start <code>"
      else if (p.cmd === 'start') r = p.arg ? await command('import', who, env, now, p.arg) : await command('help', who, env, now)
      else r = await command(p.cmd, who, env, now, p.arg)
    } catch (e) {
      console.error(e)
      r = { text: lang === 'ru' ? 'Что-то пошло не так. Можно попробовать ещё раз.' : 'Something went wrong. Please try again.' }
    }
    if (r.file) {
      const form = new FormData()
      form.append('chat_id', String(m.chat.id))
      form.append('caption', toHtml(r.text))
      form.append('parse_mode', 'HTML')
      form.append('document', new Blob([r.file.bytes], { type: 'application/gzip' }), r.file.name)
      await call(env, 'sendDocument', form)
      return ok()
    }
    return reply({ method: 'sendMessage', chat_id: m.chat.id, text: toHtml(r.text), parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(r.buttons ? { reply_markup: keyboard(r.buttons) } : {}) })
  }
  if (u.callback_query) {
    const q = u.callback_query, from = q.from ?? {}
    const lang = langOf(from.language_code)
    const who = { platform: 'telegram', uid: String(from.id), name: from.username ? `@${from.username}` : (from.first_name ?? ''), lang, when: (ms) => day(ms, lang) }
    const r = await press(String(q.data ?? ''), who, env, now)
    // the spinner on the button stops when the press is answered
    await call(env, 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {})
    if (!q.message) return ok()
    return reply({ method: 'editMessageText', chat_id: q.message.chat.id, message_id: q.message.message_id, text: toHtml(r.text), parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: keyboard(r.buttons) })
  }
  return ok()
}
