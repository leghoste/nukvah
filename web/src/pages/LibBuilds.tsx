// Allogenes, "My builds": the player's builds with a search, an element and a tag filter and a sort (by date, name, character,
// element, or a number of the character screen: the stats the game shows without the team; CV of the five pieces,
// 2 × CRIT Rate + CRIT DMG over substats and a crit circlet's main stat: core/library/build.ts critValue).
import { useMemo, useState } from 'react'
import type { Lang } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import { SLOTS, type Build, type Library as Lib } from '../core/library/types'
import { buildToMember, critValue } from '../core/library/build'
import { screenOf } from '../core/engine/screen'
import { defaultMember } from '../app/state'
import { ArtifactIcon, imgUrl, Tile } from '../app/icons'
import { fmtStat, STAT_LABEL } from '../app/i18n'
import { CardBg, cardTone, toneStyle } from '../app/namecards'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'
import { liveTag, tagPass, useArtTags } from '../app/artTags'
import { TagFilter, TagManager, TagPills } from './LibTags'
import { EleFilter, ELEMENTS, matches, remember, remembered, SearchBox, SortSelect, type SortOption } from './LibTools'

const weapons = weaponsJson as unknown as Record<string, { name: Record<Lang, string>; rarity: number }>
const sets = setsJson as unknown as Record<string, { name: Record<Lang, string> }>
const known = (k: string) => { try { getCharacter(k); return true } catch { return false } }

type StatKey = 'atk' | 'hp' | 'def' | 'eleMas' | 'enerRech_' | 'critRate_' | 'critDMG_' | 'dmg' | 'cv'
type SortKey = 'date' | 'name' | 'char' | 'element' | StatKey
const STAT_SORTS: StatKey[] = ['atk', 'hp', 'def', 'eleMas', 'enerRech_', 'critRate_', 'critDMG_', 'dmg', 'cv']
const isStat = (k: SortKey): k is StatKey => (STAT_SORTS as string[]).includes(k)
/** the direction a key starts in: numbers and dates largest first, words from A */
const downFirst = (k: SortKey) => k === 'date' || isStat(k)

/** what the build card and the sort read: the character screen, the own-element DMG Bonus and the artifacts' CV */
interface Numbers { screen: Record<string, number>; own: string; cv: number }

export function buildTitle(b: Build, lang: Lang) {
  const c = getCharacter(b.charKey)
  return b.name || (b.ingame ? `${c.name[lang]}: ${lang === 'ru' ? 'как в игре' : 'as in the game'}` : c.name[lang])
}

export function LibBuilds({ lang, lib, save, onEdit, onNew, onCalc, onFind, onCompare }: { lang: Lang; lib: Lib; save: (l: Lib) => Promise<void>; onEdit: (b: Build) => void; onNew: () => void; onCalc: (b: Build) => void; onFind?: (b: Build) => void; onCompare?: (b: Build) => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [q, setQ] = useState('')
  const [ele, setEle] = useState<string | null>(() => remembered('builds.ele', null))
  const [sort, setSort] = useState<SortKey>(() => remembered('builds.sort', 'date'))
  const [down, setDown] = useState<boolean>(() => remembered('builds.down', true))
  const tags = useArtTags()
  const tagById = useMemo(() => new Map(tags.map((x) => [x.id, x])), [tags])
  const [tag0, setTag] = useState<string>(() => remembered('builds.tag', ''))
  // a removed tag filters nothing (artTags.ts liveTag)
  const tag = liveTag(tag0, tags)
  const [manage, setManage] = useState(false)

  const options: SortOption<SortKey>[] = [
    { key: 'date', label: t('By date', 'По дате') },
    { key: 'name', label: t('By name', 'По названию') },
    { key: 'char', label: t('By character', 'По персонажу') },
    { key: 'element', label: t('By element', 'По элементу') },
    ...(['atk', 'hp', 'def', 'eleMas', 'enerRech_', 'critRate_', 'critDMG_'] as const).map((k) => ({ key: k, label: STAT_LABEL[k][lang] })),
    { key: 'dmg', label: t('Elemental DMG Bonus', 'Бонус элементального урона') },
    { key: 'cv', label: t('Crit Value (CV)', 'Критмасса (КМ)') },
  ]

  const builds = useMemo(() => lib.builds.filter((b) => known(b.charKey)), [lib])
  // builds per character («Сравнить» shows when there are two or more)
  const perChar = useMemo(() => { const m = new Map<string, number>(); for (const b of builds) m.set(b.charId, (m.get(b.charId) ?? 0) + 1); return m }, [builds])
  // the numbers of every build (the card shows them; the stat sorts read them)
  const nums = useMemo(() => {
    const out = new Map<string, Numbers>()
    for (const b of builds) {
      const s = buildToMember(b, lib, defaultMember(b.charKey).weapon)
      const own = `${getCharacter(b.charKey).element}_dmg_`
      let cv = 0
      for (const id of Object.values(b.arts)) { const a = id ? lib.arts.find((x) => x.id === id) : undefined; if (a) cv += critValue(a) }
      out.set(b.id, { screen: s ? (screenOf(s.member) as Record<string, number>) : {}, own, cv })
    }
    return out
  }, [builds, lib])

  const shown = useMemo(() => {
    const words = (b: Build) => {
      const c = getCharacter(b.charKey)
      const w = b.weaponId ? lib.weapons.find((x) => x.id === b.weaponId) : undefined
      const setKeys = [...new Set(Object.values(b.arts).map((id) => lib.arts.find((a) => a.id === id)?.setKey).filter((k): k is string => !!k))]
      return [b.name, c.name.en, c.name.ru, b.note, ...(b.tags ?? []).map((id) => tagById.get(id)?.name), w && weapons[w.key]?.name.en, w && weapons[w.key]?.name.ru, ...setKeys.flatMap((k) => [sets[k]?.name.en, sets[k]?.name.ru])]
    }
    const charName = (b: Build) => getCharacter(b.charKey).name[lang]
    const value = (b: Build, k: StatKey) => {
      const n = nums.get(b.id)
      if (!n) return 0
      return k === 'cv' ? n.cv : k === 'dmg' ? n.screen[n.own] ?? 0 : n.screen[k] ?? 0
    }
    const cmp = (a: Build, b: Build): number => {
      const byName = buildTitle(a, lang).localeCompare(buildTitle(b, lang), lang)
      const byChar = charName(a).localeCompare(charName(b), lang) || Number(!!b.ingame) - Number(!!a.ingame) || byName
      if (sort === 'date') return a.updatedAt - b.updatedAt || byName
      if (sort === 'name') return byName
      if (sort === 'char') return byChar
      if (sort === 'element') return ELEMENTS.indexOf(getCharacter(a.charKey).element as never) - ELEMENTS.indexOf(getCharacter(b.charKey).element as never) || byChar
      return value(a, sort) - value(b, sort) || byChar
    }
    const list = builds.filter((b) => (!ele || getCharacter(b.charKey).element === ele) && tagPass(tag, b.tags) && matches(q, words(b)))
    return list.sort((a, b) => (down ? -cmp(a, b) : cmp(a, b)))
  }, [builds, lib, nums, q, ele, tag, sort, down, lang, tagById])

  const pickSort = (k: SortKey) => { setSort(k); setDown(downFirst(k)); remember('builds.sort', k); remember('builds.down', downFirst(k)) }
  const resetFilters = () => { setQ(''); setEle(null); setTag(''); remember('builds.ele', null); remember('builds.tag', '') }
  return (
    <>
      <div className="lib-tools">
        <SearchBox value={q} onChange={setQ} placeholder={t('Name, character, weapon, set', 'Название, персонаж, оружие, сет')} />
        <EleFilter lang={lang} value={ele} onChange={(e) => { setEle(e); remember('builds.ele', e) }} />
        <TagFilter lang={lang} tags={tags} value={tag} onChange={(v) => { setTag(v); remember('builds.tag', v) }} />
        <span className="bar-gap" />
        <SortSelect lang={lang} options={options} value={sort} onChange={pickSort} down={down} onDown={(d) => { setDown(d); remember('builds.down', d) }} />
        <button className="ghost on-dark" onClick={() => setManage(true)}>{t('Tags', 'Теги')}</button>
      </div>
      {!shown.length && builds.length > 0 && <p className="lib-none">{t('Nothing found', 'Ничего не нашлось')} <button className="small ghost on-dark" onClick={resetFilters}>{t('Reset the filters', 'Сбросить фильтры')}</button></p>}
      <ul className="build-list">
        {shown.map((b) => {
          const c = getCharacter(b.charKey)
          const w = b.weaponId ? lib.weapons.find((x) => x.id === b.weaponId) : undefined
          const n = Object.values(b.arts).filter(Boolean).length
          return (
            <li key={b.id} className={cardTone(b.charKey) ? 'on-card' : ''} style={toneStyle(b.charKey)}>
              <CardBg id={b.charKey} />
              <Tile src={imgUrl('c', b.charKey)} rarity={c.rarity} size={64} />
              <div className="lib-main">
                <h3>{buildTitle(b, lang)}<TagPills ids={b.tags} tagById={tagById} max={3} /></h3>
                <p>{w && weapons[w.key] ? `${weapons[w.key].name[lang]} R${w.refinement}` : t('no weapon', 'без оружия')} · {n}/5 {t('artifacts', 'арт.')}</p>
                <BuildStats n={nums.get(b.id)} lang={lang} hot={isStat(sort) ? sort : undefined} />
                <div className="build-gear">
                  {w && weapons[w.key] && <Tile src={imgUrl('w', w.key)} rarity={weapons[w.key].rarity} size={34} />}
                  {SLOTS.map((s) => { const a = lib.arts.find((x) => x.id === b.arts[s]); return a ? <span key={s} className={`tile r${a.rarity}`} style={{ width: 34, height: 34 }} title={sets[a.setKey]?.name[lang]}><ArtifactIcon set={a.setKey} slot={s} size={34} /></span> : <span key={s} className="tile none" style={{ width: 34, height: 34 }} /> })}
                </div>
              </div>
              <button className="ghost" onClick={() => onEdit(b)}>{t('Edit', 'Изменить')}</button>
              <button className="ghost" onClick={() => onCalc(b)}>{t('To the calculator', 'В калькулятор')}</button>
              {onFind && <button className="ghost" onClick={() => onFind(b)}>{t('Find a build', 'Подобрать')}</button>}
              {onCompare && (perChar.get(b.charId) ?? 0) >= 2 && <button className="ghost lib-compare" onClick={() => onCompare(b)}>{t('Compare', 'Сравнить')}</button>}
            </li>
          )
        })}
        <li><button className="lib-add" disabled={!lib.chars.length} onClick={onNew}><span className="plus" aria-hidden="true">+</span>{t('New build', 'Новая сборка')}</button></li>
      </ul>
      {manage && <TagManager lang={lang} lib={lib} save={save} tags={tags} onClose={() => setManage(false)} />}
    </>
  )
}

/** a build's character screen (the stats the game shows, without the team): HP, ATK, DEF, EM, CRIT, ER, own DMG%;
 * the stat the list is sorted by is marked, and CV shows when it is the sort */
function BuildStats({ n, lang, hot }: { n?: Numbers; lang: Lang; hot?: StatKey }) {
  if (!n) return null
  const sc = n.screen
  const keys = ['hp', 'atk', 'def', 'eleMas', 'critRate_', 'critDMG_', 'enerRech_', n.own]
  const hotKey = hot === 'dmg' ? n.own : hot
  return (
    <dl className="build-stats">
      {keys.filter((k) => (sc[k] ?? 0) > 0).map((k) => <div key={k} className={k === hotKey ? 'hot' : undefined}><dt>{STAT_SHORT[k]?.[lang] ?? STAT_LABEL[k]?.[lang] ?? k}</dt><dd>{fmtStat(k, sc[k] ?? 0, lang)}</dd></div>)}
      {hot === 'cv' && <div className="hot"><dt>{lang === 'ru' ? 'КМ' : 'CV'}</dt><dd>{n.cv.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 })}</dd></div>}
    </dl>
  )
}
const STAT_SHORT: Record<string, Record<Lang, string>> = {
  hp: { en: 'HP', ru: 'HP' }, atk: { en: 'ATK', ru: 'Атк' }, def: { en: 'DEF', ru: 'Защ' }, eleMas: { en: 'EM', ru: 'МС' },
  critRate_: { en: 'CR', ru: 'КШ' }, critDMG_: { en: 'CD', ru: 'КУ' }, enerRech_: { en: 'ER', ru: 'ВЭ' },
}
