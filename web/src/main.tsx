// first: the language a /ru/ or /en/ address asks for (app/langFromPath.ts)
import './app/langFromPath'
// then: the Traveler's Russian name follows the chosen look (app/travelerName.ts)
import './app/travelerName'
import site from './data/site.json'
import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { useEffect, useState } from 'react'
import App from './App.tsx'
import { Atlas } from './app/Atlas'
import { Sky } from './app/Sky'
import './motion.css'
import './mobile.css'
import { savedLang } from './app/MainNav'
import { Page, Shell, previewFromRoute } from './pages'
import { ErrorScreen } from './app/ErrorScreen'
import { logDebug, startDebugLog } from './app/debugLog'
import { NotFound } from './pages/NotFound'

// the rolling log a reader can save from the error screen or the Discord window (app/debugLog.ts)
startDebugLog()

// a site image whose request failed (a dropped connection, a Pages hiccup) gets one more try instead of staying a broken
// icon (Max, 2026-12-03: Gorou's icon in a set card, while the file itself was fine)
document.addEventListener('error', (ev) => {
  const img = ev.target
  if (!(img instanceof HTMLImageElement) || img.dataset.retried || !img.src.startsWith(location.origin)) return
  img.dataset.retried = '1'
  const src = img.src
  setTimeout(() => { img.src = `${src}${src.includes('?') ? '&' : '?'}retry=1` }, 1000)
}, true)

/** A page that failed to draw (a broken saved team in the link, a bug): says so and offers a clean start instead of an
 * empty page (app/ErrorScreen.tsx); the failure goes into the debug log with the first lines of where it happened. */
class Recover extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    logDebug('crash', `${error.message} |${(info.componentStack ?? '').split('\n').slice(1, 5).map((l) => l.trim().replace(/^at /, '').replace(/ \(.*\)$/, '')).join(' < ')}`)
  }
  render() {
    if (!this.state.error) return this.props.children
    return <ErrorScreen error={this.state.error} />
  }
}

/** the section in the address: #/atlas/… for the Atlas, anything else is the calculator's team */
function Root() {
  const [route, setRoute] = useState(() => (location.hash.startsWith('#/') ? location.hash.slice(1) : ''))
  const [lang, setLang] = useState(savedLang)
  // the reader switched between Lumine and Aether: draw everything again with the other portraits
  const [look, setLook] = useState(0)
  useEffect(() => {
    const on = () => setLook((n) => n + 1)
    window.addEventListener('traveler-look', on)
    return () => window.removeEventListener('traveler-look', on)
  }, [])
  useEffect(() => {
    // a new section (or another kind of Atlas list) starts at the top; choosing an item inside one keeps the place
    const place = (r: string) => { const p = r.split('?')[0].split('/'); return p.slice(0, p[1] === 'atlas' ? 3 : 2).join('/') }
    let last = place(location.hash.startsWith('#/') ? location.hash.slice(1) : '')
    const on = () => {
      const r = location.hash.startsWith('#/') ? location.hash.slice(1) : ''
      setRoute(r); setLang(savedLang())
      if (place(r) !== last) window.scrollTo(0, 0)
      last = place(r)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  if (route.startsWith('/atlas')) return <Atlas key={look} lang={lang} route={route} />
  const preview = previewFromRoute(route)
  if (preview) return <Page key={look} page={preview} lang={lang} route={route} />
  // "#/" alone is the calculator; any other "#/…" is an address the site does not know
  if (route.length > 1 && route.startsWith('/')) return <Shell lang={lang} current="notfound" title={lang === 'ru' ? 'Нет страницы' : 'Not found'}><NotFound lang={lang} route={route} /></Shell>
  return <App />
}

// who made this, for anyone opening the console (data/site.json)
console.info(`%c${site.name}%c · ${site.url} · ${site.repo} · Discord: ${site.discord.tag} · Telegram: @${site.telegram.tag}`, 'font-weight:700', '')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Recover>
      <Sky />
      <Root />
    </Recover>
  </StrictMode>,
)
