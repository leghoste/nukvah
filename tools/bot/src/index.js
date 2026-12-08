// Nukvah's Discord and Telegram bots: one Cloudflare Worker with a D1 database (tools/bot/README.md).
//
// A player sends their data from the site; the bot keeps the latest copy under a profile that their Discord and
// Telegram accounts reach, and shows it on command. The damage numbers are the site's: it computes them when it
// sends, the bot never runs the engine (it does not fit a free Worker's 10 ms of CPU). Nothing is kept about
// visitors beyond that: no messages, no addresses, Workers Logs off.
//
//   /discord   Discord's Interactions Endpoint (discord.js)
//   /telegram  Telegram's webhook (telegram.js)
//   /api/...   the site (api.js)

import { api } from './api.js'
import { discord } from './discord.js'
import { telegram } from './telegram.js'
import { sweep } from './store.js'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/' && request.method === 'GET') return new Response('Nukvah bot: Discord and Telegram. https://leghoste.github.io/nukvah/\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    if (url.pathname === '/discord' && request.method === 'POST') return discord(request, env)
    if (url.pathname === '/telegram' && request.method === 'POST') return telegram(request, env)
    if (url.pathname.startsWith('/api/')) return api(request, env, url)
    return new Response('not found', { status: 404 })
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(sweep(env.DB, Date.now()))
  },
}
