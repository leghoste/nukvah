// What the Discord and Telegram bots keep and why (Max, 8 Dec 2026: the bots' own pages, linked from their /help
// only; not in the navigation or the footer, the site's Legal page stays as it is). One text for both, with the lines
// that differ by platform. Routes: #/bot/discord, #/bot/telegram. Kept in step with tools/bot (README, store.js).
import type { ReactNode } from 'react'
import type { Lang } from '../core/engine/types'
import site from '../data/site.json'
import { PageHead } from './parts'

export type BotPlatform = 'discord' | 'telegram'
export const botPlatformFromRoute = (route: string): BotPlatform | null => (/^\/bot\/(discord|telegram)\b/.exec(route)?.[1] as BotPlatform | undefined) ?? null
/** the header's short line next to the logo (the page's own heading is botPageTitle) */
export const botShellTitle = (p: BotPlatform, lang: Lang) => `${lang === 'ru' ? 'Бот' : 'Bot'} · ${p === 'discord' ? 'Discord' : 'Telegram'}`
export const botPageTitle = (p: BotPlatform, lang: Lang) => (lang === 'ru' ? `Бот Nukvah в ${p === 'discord' ? 'Discord' : 'Telegram'}` : `Nukvah bot on ${p === 'discord' ? 'Discord' : 'Telegram'}`)

const X = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>
const C = ({ children }: { children: string }) => <code>{children}</code>

export function BotPrivacy({ lang, platform }: { lang: Lang; platform: BotPlatform }) {
  const ru = lang === 'ru'
  const ds = platform === 'discord'
  const contacts = <><X href={site.discord.contact}>Discord {site.discord.tag}</X>, <X href={site.telegram.contact}>Telegram @{site.telegram.tag}</X></>
  return (
    <>
      <PageHead title={botPageTitle(platform, lang)} />
      <article className="legal">
        {ru ? (
          <>
            <p>Бот показывает в {ds ? 'Discord' : 'Telegram'} отряды и сборки из данных, которые игрок сам отправил с сайта Nukvah. Бот принадлежит {site.owner}, автору Nukvah. Связь: {contacts}.</p>

            <h3>Что бот хранит</h3>
            <ul>
              <li>ID аккаунта {ds ? 'Discord' : 'Telegram'} и имя пользователя.</li>
              <li>Привязанные устройства: хеш случайного ключа устройства (сам ключ остаётся в браузере), подпись вида «Windows · Chrome» и дату последней отправки.</li>
              <li>Копию данных, отправленную с сайта: персонажи, оружие, артефакты, сборки, отряды, метки, персонажи Алхимии, настройки, и посчитанные сайтом цифры по отрядам и сборкам. Хранятся последняя копия и, 7 дней, предыдущая.</li>
            </ul>
            <p>Чего бот не хранит: {ds ? 'сообщения, серверы, каналы, списки друзей' : 'сообщения, чаты, контакты, номер телефона'}, IP-адреса. Журналы запросов выключены.</p>

            <h3>Зачем</h3>
            <p>Только чтобы показывать игроку его данные по командам. {ds ? 'Ответы бота видит только сам игрок, пока он не выложит карточку в канал.' : 'Бот отвечает только в личных сообщениях.'} Данные не передаются третьим лицам, не продаются и не используются для рекламы или обучения моделей. Основание: игрок сам отправляет данные, чтобы бот их показывал (GDPR, ст. 6(1)(b)).</p>

            <h3>Где и сколько</h3>
            <p>На Cloudflare (Workers и D1). Профиль хранится, пока игрок его не удалит; профиль без отправок и команд 12 месяцев удаляется сам. Код для отправки действует 10 минут.</p>

            <h3>Управление данными</h3>
            <ul>
              <li><C>/me</C>: что хранится.</li>
              <li><C>/export</C>: вся копия файлом.</li>
              <li><C>/unlink</C>: отвязать устройство.</li>
              <li><C>/forget</C>: удалить профиль и всё, что в нём, сразу.</li>
            </ul>
            <p>Если команда не помогла, запрос можно отправить автору по ссылкам выше, ответ придёт в течение 30 дней. {ds ? 'Сообщения в самом Discord обрабатывает Discord по своей политике.' : 'Сообщения в самом Telegram обрабатывает Telegram по своей политике.'}</p>
            <p>Редакция от 8 декабря 2026.</p>
          </>
        ) : (
          <>
            <p>The bot shows on {ds ? 'Discord' : 'Telegram'} the teams and builds from data a player sent from the Nukvah site themselves. The bot belongs to {site.owner}, the author of Nukvah. Contact: {contacts}.</p>

            <h3>What the bot keeps</h3>
            <ul>
              <li>The {ds ? 'Discord' : 'Telegram'} account ID and username.</li>
              <li>Linked devices: the hash of a random device key (the key itself stays in the browser), a label like “Windows · Chrome” and the date of the last push.</li>
              <li>The copy of the data sent from the site: characters, weapons, artifacts, builds, teams, tags, Alchemy characters, settings, and the numbers the site computed for teams and builds. The latest copy is kept, and the previous one for 7 days.</li>
            </ul>
            <p>What the bot does not keep: {ds ? 'messages, servers, channels, friend lists' : 'messages, chats, contacts, phone numbers'}, IP addresses. Request logs are off.</p>

            <h3>Why</h3>
            <p>Only to show players their own data on command. {ds ? 'Only the player sees the bot’s replies, unless they post a card to a channel.' : 'The bot replies in private messages only.'} The data is not shared with third parties, not sold, and not used for ads or for training models. Basis: the player sends the data so that the bot shows it (GDPR, Art. 6(1)(b)).</p>

            <h3>Where and for how long</h3>
            <p>On Cloudflare (Workers and D1). A profile stays until the player deletes it; a profile with no pushes or commands for 12 months is deleted on its own. A code for sending works for 10 minutes.</p>

            <h3>Managing the data</h3>
            <ul>
              <li><C>/me</C>: what is kept.</li>
              <li><C>/export</C>: the whole copy as a file.</li>
              <li><C>/unlink</C>: unlink a device.</li>
              <li><C>/forget</C>: delete the profile and everything in it, at once.</li>
            </ul>
            <p>If a command does not help, a request can go to the author through the links above; the answer comes within 30 days. {ds ? 'Messages on Discord itself are handled by Discord under its own policy.' : 'Messages on Telegram itself are handled by Telegram under its own policy.'}</p>
            <p>Version of 8 December 2026.</p>
          </>
        )}
      </article>
    </>
  )
}
