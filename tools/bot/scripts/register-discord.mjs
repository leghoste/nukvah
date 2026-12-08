// Puts the bot's slash commands on Discord (global commands of the application, installable on servers and on
// user accounts, usable in servers, the bot's DMs and other DMs). Run once, and again whenever COMMANDS change:
//   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... node tools/bot/scripts/register-discord.mjs
import { COMMANDS } from './commands.mjs'

const app = process.env.DISCORD_APP_ID, token = process.env.DISCORD_BOT_TOKEN
if (!app || !token) { console.error('DISCORD_APP_ID and DISCORD_BOT_TOKEN are needed'); process.exit(1) }

const body = COMMANDS.map((c) => ({
  type: 1,
  name: c.name,
  description: c.en,
  description_localizations: { ru: c.ru },
  // 0: installed on a server, 1: installed on a user account
  integration_types: [0, 1],
  // 0: a server, 1: the bot's DM, 2: other DMs and group DMs
  contexts: [0, 1, 2],
  ...(c.code ? { options: [{ type: 3, name: 'code', description: 'The code the site showed, like ABCD-EFGH', description_localizations: { ru: 'Код, который показал сайт, вида ABCD-EFGH' }, required: true, min_length: 8, max_length: 16 }] } : {}),
}))

const r = await fetch(`https://discord.com/api/v10/applications/${app}/commands`, {
  method: 'PUT',
  headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
console.log(r.status, (await r.text()).slice(0, 400))
