# Nukvah's Discord and Telegram bots (Cloudflare Worker + D1)

One Worker, `nukvah-bot`, serves both bots and the site. A player sends their data from the site; the bot keeps the
latest copy under a profile that their Discord and Telegram accounts reach, and shows it on command. Sending again
replaces the copy. Design: https://claude.ai/artifact/BN3MAfu7AWoYLMHVVeC1uH

- **The site computes, the bot shows.** The damage numbers in the bot are the ones the site computed when it sent the
  data (the head's `summary`). The engine does not fit a free Worker (10 ms of CPU a request, 1 s to start; measured
  8 Dec 2026 on 0.17.6: a team takes 26 ms at the median, the engine's bundle 1.6 s to load).
- **Sending.** The first time by code: the site puts the data in the bot's inbox and gets an 8-character code; the
  player gives it to a bot (`/import` on Discord, a `t.me/<bot>?start=<code>` link on Telegram). The site sends a
  random device key along; the bot keeps its SHA-256, and from then on that device pushes with the key alone
  (`/api/push`). A code from a device already linked to a profile adds the new messenger account to that profile.
- **What is kept** (migrations/0001_init.sql): profile; Discord/Telegram user id and name; device key hashes with a
  label like "Windows · Chrome"; the current copy and the previous one (7 days, for `/undo`); codes waiting 10
  minutes. The copy's full data (the site's transfer payload, gzipped) is kept as it is and never read; the commands
  read the small head. No messages, no addresses, Workers Logs off. A profile idle for 12 months is deleted (the
  daily cron), `/forget` deletes it at once, `/export` hands the copy back as a file.
- **Pages on the site** (linked from `/help` only): `#/bot/discord`, `#/bot/telegram` (web/src/pages/BotPrivacy.tsx).

Files: `src/index.js` (routes), `src/discord.js` (interactions, Ed25519 check), `src/telegram.js` (webhook),
`src/api.js` (the site's calls), `src/core.js` (the commands, the same on both), `src/store.js` (D1),
`src/texts.js` (RU/EN), `scripts/` (command registration, Telegram setup), `test/` (`npm test`: the whole bot
against Node's SQLite in place of D1).

## Setting it up (once)

From this folder, with wrangler signed in to the Cloudflare account (it needs Workers and D1 write access):

```powershell
npx wrangler d1 create nukvah-bot           # prints the database_id: put it in wrangler.toml
npx wrangler d1 migrations apply nukvah-bot --remote
npx wrangler deploy                          # prints https://nukvah-bot.<subdomain>.workers.dev
```

**Discord.** At https://discord.com/developers/applications: New Application "Nukvah". From General Information
take the Application ID and the Public Key; from Bot, the token (Reset Token). Then:

```powershell
npx wrangler secret put DISCORD_PUBLIC_KEY
$env:DISCORD_APP_ID="..."; $env:DISCORD_BOT_TOKEN="..."; node scripts/register-discord.mjs
```

and in General Information set Interactions Endpoint URL to `https://nukvah-bot.<subdomain>.workers.dev/discord`
(Discord checks it at once with a signed ping). Installation: both Guild Install and User Install, scope
`applications.commands` (the bot needs no permissions: it only answers commands).

**Telegram.** In @BotFather: `/newbot`, then the token. Make a random secret (letters, digits, `_`, `-`, up to 256):

```powershell
npx wrangler secret put TG_TOKEN
npx wrangler secret put TG_SECRET
$env:TG_TOKEN="..."; $env:TG_SECRET="..."; $env:BOT_URL="https://nukvah-bot.<subdomain>.workers.dev"; node scripts/setup-telegram.mjs
```

## Point the site at it

The site's default is in `web/src/core/bot.ts` (`BOT_URL`, `BOT_TELEGRAM`); `VITE_BOT_URL` overrides it at build time,
`localStorage.botUrl` in one browser.

## Local development

`npx wrangler dev --port 8798` runs the Worker with a local D1 (`npx wrangler d1 migrations apply nukvah-bot --local`
first); `localStorage.botUrl = 'http://127.0.0.1:8798'` on the dev site.
