import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** The site is one document with hash routes, so a search engine sees one address. Two more addresses, /ru/ and /en/,
 * give it a page per language: the same app (absolute asset paths, so the copy works from a subfolder) with the head
 * written in that language, its own canonical and hreflang links to the others. app/langFromPath.ts sets the UI
 * language from the address. The root stays the x-default with both languages. */
const SITE = 'https://leghoste.github.io/nukvah/'

const PAGES = {
  ru: {
    locale: 'ru_RU',
    title: 'Калькулятор урона Геншин (Genshin Impact): Nukvah',
    description: 'Nukvah: калькулятор урона отрядов в Геншине (Genshin Impact) на русском. Урон за ротацию, баффы по таймлайну, KQMS-статы, сравнение билдов, оружия и артефактов, проверка через gcsim. Бесплатно и без регистрации.',
    ogTitle: 'Nukvah: калькулятор урона Геншин',
    ogDescription: 'Калькулятор урона отрядов в Геншине: ротации, баффы, KQMS-статы, сравнение билдов и оружия.',
  },
  en: {
    locale: 'en_US',
    title: 'Genshin Impact Damage Calculator: Nukvah team DPS calculator',
    description: 'Nukvah is a free Genshin Impact damage calculator: team DPS over a full rotation, buffs on a timeline, KQMS stats, build, weapon and artifact comparisons, checked against gcsim. No sign-up.',
    ogTitle: 'Nukvah: a Genshin calculation hub',
    ogDescription: 'Genshin Impact team damage calculator: rotations, KQMS stats, buffs, build comparisons.',
  },
} as const

export type SeoLang = keyof typeof PAGES

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** the root document's head rewritten for one language page */
export function languagePage(html: string, lang: SeoLang, base = new URL(SITE).pathname): string {
  const p = PAGES[lang]
  const url = `${SITE}${lang}/`
  const meta = (re: RegExp, value: string) => { if (!re.test(html)) throw new Error(`seoPages: ${re} not in index.html`); html = html.replace(re, `$1${attr(value)}$2`) }
  meta(/(<html lang=")[^"]*(")/, lang)
  meta(/(<title>)[^<]*(<\/title>)/, p.title)
  meta(/(<meta name="description" content=")[^"]*(")/, p.description)
  meta(/(<link rel="canonical" href=")[^"]*(")/, url)
  meta(/(<meta property="og:url" content=")[^"]*(")/, url)
  meta(/(<meta property="og:locale" content=")[^"]*(")/, p.locale)
  meta(/(<meta property="og:locale:alternate" content=")[^"]*(")/, lang === 'ru' ? 'en_US' : 'ru_RU')
  meta(/(<meta property="og:title" content=")[^"]*(")/, p.ogTitle)
  meta(/(<meta property="og:description" content=")[^"]*(")/, p.ogDescription)
  meta(/(<meta name="twitter:title" content=")[^"]*(")/, p.ogTitle)
  meta(/(<meta name="twitter:description" content=")[^"]*(")/, p.ogDescription)
  // a path relative to the root page would point into the language folder
  html = html.replace(/(href|src)="\.\//g, `$1="${base}`)
  return html
}

export function seoPages(): Plugin {
  let outDir = 'dist'
  let base = '/'
  return {
    name: 'nukvah-seo-pages',
    apply: 'build',
    configResolved(c) { base = c.base; outDir = c.build.outDir.startsWith('/') ? c.build.outDir : join(c.root, c.build.outDir) },
    closeBundle() {
      const html = readFileSync(join(outDir, 'index.html'), 'utf8')
      for (const lang of Object.keys(PAGES) as SeoLang[]) {
        mkdirSync(join(outDir, lang), { recursive: true })
        writeFileSync(join(outDir, lang, 'index.html'), languagePage(html, lang, base))
      }
    },
  }
}
