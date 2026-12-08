// The site's sections. The calculator keeps its team in the address (#<state>); the other sections live under #/…,
// and the calculator's last address is kept so its link returns to the same team.
import type { Lang } from '../core/engine/types'

export const SECTIONS = [
  { id: 'calc', href: () => `#${sessionStorage.getItem('calcHash') ?? ''}`, en: 'Calculator', ru: 'Калькулятор' },
  { id: 'alchemy', href: () => '#/alchemy', en: 'Alchemy', ru: 'Алхимия' },
  { id: 'library', href: () => '#/library', en: 'Allogenes', ru: 'Аллогены', hint: { en: 'My characters & gear', ru: 'Мои персонажи и снаряжение' } },
  { id: 'atlas', href: () => '#/atlas', en: 'Atlas', ru: 'Атлас' },
  { id: 'enemies', href: () => '#/enemies', en: 'Enemies', ru: 'Противники' },
  { id: 'glossary', href: () => '#/glossary', en: 'Glossary', ru: 'Глоссарий' },
  { id: 'realms', href: () => '#/realms', en: 'Realms', ru: 'Миры' },
] as const

export function MainNav({ lang, current }: { lang: Lang; current: (typeof SECTIONS)[number]['id'] | 'legal' | 'notfound' }) {
  return (
    <nav className="main-nav" aria-label={lang === 'ru' ? 'Разделы сайта' : 'Site sections'}>
      {SECTIONS.map((s) => (
        <a key={s.id} href={s.href()} className={s.id === current ? 'on' : ''} aria-current={s.id === current ? 'page' : undefined} title={'hint' in s ? s.hint[lang] : undefined}>{s[lang]}</a>
      ))}
    </nav>
  )
}

/** whose characters the numbers are for. A stub until the Library stores an account: "General" is the only mode. */
export function ScopeStub({ lang }: { lang: Lang }) {
  const ru = lang === 'ru'
  return (
    <div className="lang scope" role="group" aria-label={ru ? 'Чьи персонажи' : 'Whose characters'}
      title={ru ? 'Скоро: расчёт на своих персонажах из Библиотеки, а не на общих сборках' : 'Soon: count with your own characters from the Library instead of the general builds'}>
      <button disabled>{ru ? 'Мои' : 'Mine'}</button>
      <button className="on" disabled>{ru ? 'Общие' : 'General'}</button>
    </div>
  )
}

/** the language the reader last chose (the calculator keeps it in its state; other sections read it here) */
export const savedLang = (): Lang => (localStorage.getItem('lang') as Lang | null) ?? (navigator.language.startsWith('ru') ? 'ru' : 'en')
