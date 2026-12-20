import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { languagePage } from '../../seoPages'

const root = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')

describe('language pages for search engines', () => {
  it.each(['ru', 'en'] as const)('%s page: own lang, canonical, og:url; hreflang links kept', (lang) => {
    const html = languagePage(root, lang)
    expect(html).toContain(`<html lang="${lang}">`)
    expect(html).toContain(`<link rel="canonical" href="https://leghoste.github.io/nukvah/${lang}/" />`)
    expect(html).toContain(`<meta property="og:url" content="https://leghoste.github.io/nukvah/${lang}/" />`)
    for (const h of ['ru', 'en', 'x-default']) expect(html).toContain(`hreflang="${h}"`)
    expect(html).toContain('google-site-verification')
    expect(html.match(/<title>/g)).toHaveLength(1)
  })
  it('root keeps its own canonical', () => {
    expect(root).toContain('<link rel="canonical" href="https://leghoste.github.io/nukvah/" />')
  })
})
