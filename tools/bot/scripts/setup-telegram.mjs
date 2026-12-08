// Points the Telegram bot at the Worker and fills its command menu and descriptions, RU and EN:
//   TG_TOKEN=... TG_SECRET=... BOT_URL=https://nukvah-bot.<subdomain>.workers.dev node tools/bot/scripts/setup-telegram.mjs
// TG_SECRET is the same value as the Worker's secret of that name (wrangler secret put TG_SECRET): Telegram sends it
// back with every update, and the Worker refuses updates without it.
import { COMMANDS } from './commands.mjs'

const token = process.env.TG_TOKEN, secret = process.env.TG_SECRET, url = process.env.BOT_URL
if (!token || !secret || !url) { console.error('TG_TOKEN, TG_SECRET and BOT_URL are needed'); process.exit(1) }

async function call(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  console.log(method, r.status, (await r.text()).slice(0, 200))
}

await call('setWebhook', { url: `${url.replace(/\/$/, '')}/telegram`, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true })
await call('setMyCommands', { commands: COMMANDS.filter((c) => c.name !== 'import').map((c) => ({ command: c.name, description: c.en })) })
await call('setMyCommands', { commands: COMMANDS.filter((c) => c.name !== 'import').map((c) => ({ command: c.name, description: c.ru })), language_code: 'ru' })
await call('setMyShortDescription', { short_description: 'Teams and builds from Nukvah, the Genshin Impact damage calculator' })
await call('setMyShortDescription', { short_description: 'Отряды и сборки из Nukvah, калькулятора урона Genshin Impact', language_code: 'ru' })
await call('setMyDescription', { description: 'Shows the teams and builds sent from leghoste.github.io/nukvah. The data is sent from the site: Allogenes → "Transfer data" → "To the bot".' })
await call('setMyDescription', { description: 'Показывает отряды и сборки, отправленные с leghoste.github.io/nukvah. Данные отправляются с сайта: Аллогены → «Перенести данные» → «В бота».', language_code: 'ru' })
