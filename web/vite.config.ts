import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import type { AtRule as PostcssAtRule, Node as PostcssNode, Plugin as PostcssPlugin } from 'postcss'
import { defineConfig, type Plugin } from 'vite'
import { seoPages } from './seoPages.ts'

/** Text the page never shows is left out of the bundle (the data files keep it for the tools): characters' passive
 * descriptions and weapons' passive texts, about a third of the data. */
function slimData(): Plugin {
  return {
    name: 'slim-data',
    enforce: 'pre',
    // the Atlas imports the full files with ?atlas: served whole, as a module of their own
    load(id) {
      if (!id.endsWith('?atlas')) return null
      return `export default ${readFileSync(id.slice(0, -'?atlas'.length), 'utf8')}`
    },
    transform(code, id) {
      if (id.includes('?atlas')) return null
      const p = id.replace(/\\/g, '/').split('?')[0]
      if (/\/src\/data\/characters\/[^/]+\.json$/.test(p)) {
        const o = JSON.parse(code)
        delete o.passives
        return { code: JSON.stringify(o), map: null }
      }
      if (/\/src\/data\/weapons\.json$/.test(p)) {
        const o = JSON.parse(code) as Record<string, Record<string, unknown>>
        for (const w of Object.values(o)) { delete w.passive; delete w.passiveName }
        return { code: JSON.stringify(o), map: null }
      }
      return null
    },
  }
}

/** Hover styles only where there is a mouse to hover with. On a touch screen a tap leaves `:hover` on, so a button
 * stays lit after it is pressed; every rule with `:hover` in it goes under `@media (hover: hover)` at build time (the
 * other selectors of a list stay where they are), and the sheets keep writing hover the plain way. */
function hoverOnlyWithMouse(): PostcssPlugin {
  return {
    postcssPlugin: 'hover-only-with-mouse',
    Once(root, { AtRule }) {
      root.walkRules((rule) => {
        if (!rule.selector.includes(':hover')) return
        for (let p: PostcssNode | undefined = rule.parent; p; p = p.parent) if (p.type === 'atrule' && ((p as PostcssAtRule).params === '(hover: hover)' || /keyframes/.test((p as PostcssAtRule).name))) return
        const hover = rule.selectors.filter((s) => s.includes(':hover'))
        const rest = rule.selectors.filter((s) => !s.includes(':hover'))
        const wrap = new AtRule({ name: 'media', params: '(hover: hover)' })
        if (rest.length) {
          wrap.append(rule.clone({ selectors: hover }))
          rule.selectors = rest
          rule.after(wrap)
        } else {
          rule.before(wrap)
          wrap.append(rule)
        }
      })
    },
  }
}

// GitHub Pages serves the site from /<repo>/; set BASE_PATH in CI.
/** the site's version, shown in the footer: the one line to change is "version" in package.json */
const VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version

const BANNER = '/*! © 2026 leghoste · AGPL-3.0-or-later · https://github.com/leghoste/nukvah */'

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  css: { postcss: { plugins: [hoverOnlyWithMouse()] } },
  // the licence line at the top of every built script (NOTICE.md)
  plugins: [slimData(), react(), seoPages(), { name: 'nukvah-banner', apply: 'build', enforce: 'post', generateBundle(_o: unknown, bundle: Record<string, { type: string; code?: string }>) { for (const c of Object.values(bundle)) if (c.type === 'chunk' && c.code !== undefined) c.code = `${BANNER}
${c.code}` } }],
})
