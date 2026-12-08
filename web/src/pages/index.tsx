// Sections that are still previews: Library, Enemies, Glossary. Each shows the layout the section will have, filled
// with the game data the site already carries where that is possible, and says what is a sample. (The Atlas is a real
// section of its own: app/Atlas.tsx.) Routes: #/library, #/enemies, #/glossary (main.tsx); #/realms is the list of sources (Realms.tsx), #/legal the licences (Legal.tsx, linked from the footer only), #/bot/discord and #/bot/telegram what the bots keep (BotPrivacy.tsx, linked from the bots' /help only), #/alchemy the single-hit section (Alchemy.tsx).
import { useEffect, type ReactNode } from 'react'
import type { Lang } from '../core/engine/types'
import { Divider, BrandHome } from '../app/Brand'
import { SiteFooter } from '../app/SiteFooter'
import { MainNav, ScopeStub, SECTIONS } from '../app/MainNav'
import { MiniBar } from '../app/MiniBar'
import { Enemies } from './Enemies'
import { Library } from './Library'
import { Glossary } from './Glossary'
import { Realms } from './Realms'
import { Legal } from './Legal'
import { Alchemy } from './Alchemy'
import { BotPrivacy, botPlatformFromRoute, botShellTitle } from './BotPrivacy'

export type PreviewId = 'alchemy' | 'library' | 'enemies' | 'glossary' | 'realms' | 'legal' | 'bot'
export const previewFromRoute = (route: string): PreviewId | null =>
  // #/transfer?c=… (the link in a transfer's QR code) is Allogenes with the transfer window open
  /^\/transfer\b/.test(route) ? 'library' : botPlatformFromRoute(route) ? 'bot' : (/^\/(alchemy|library|enemies|glossary|realms|legal)\b/.exec(route)?.[1] as PreviewId | undefined) ?? null

/** the site's header and frame around a section's content */
export function Shell({ lang, current, title, children }: { lang: Lang; current: (typeof SECTIONS)[number]['id'] | 'legal' | 'notfound'; title: string; children: ReactNode }) {
  useEffect(() => { document.documentElement.lang = lang; document.title = `${title} — Nukvah` }, [lang, title])
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <BrandHome sub={title} />
          <MainNav lang={lang} current={current} />
        </div>
        <div className="top-actions">
          <ScopeStub lang={lang} />
          <div className="lang" role="group" aria-label="Language">
            {(['ru', 'en'] as const).map((l) => <button key={l} className={l === lang ? 'on' : ''} onClick={() => { localStorage.setItem('lang', l); window.dispatchEvent(new Event('hashchange')) }}>{l.toUpperCase()}</button>)}
          </div>
        </div>
      </header>
      <MiniBar lang={lang} current={current} />
      <Divider />
      <main className={`page page-${current}`}>
        {children}
      </main>
      <SiteFooter lang={lang} page={current} />
    </div>
  )
}

export function Page({ page, lang, route }: { page: PreviewId; lang: Lang; route: string }) {
  const bot = page === 'bot' ? botPlatformFromRoute(route) : null
  const title = bot ? botShellTitle(bot, lang) : page === 'legal' ? (lang === 'ru' ? 'Лицензии' : 'Licences') : SECTIONS.find((s) => s.id === page)![lang]
  return (
    <Shell lang={lang} current={page === 'bot' ? 'legal' : page} title={title}>
      {page === 'alchemy' && <Alchemy lang={lang} />}
      {page === 'library' && <Library lang={lang} route={route} onOpenCalc={() => { location.hash = SECTIONS[0].href() }} />}
      {page === 'enemies' && <Enemies lang={lang} route={route} />}
      {page === 'glossary' && <Glossary lang={lang} route={route} />}
      {page === 'realms' && <Realms lang={lang} />}
      {page === 'legal' && <Legal lang={lang} />}
      {bot && <BotPrivacy lang={lang} platform={bot} />}
    </Shell>
  )
}
