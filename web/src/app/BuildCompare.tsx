// The builds of one character side by side (app/compareBuilds.ts): a list by percent of the best, in the same scenario
// for all, «Сам по себе» or a saved team the character is in. Shown in the character's card (Allogenes → Characters)
// and as a window from «Сравнить» on a build (Allogenes → Builds).
import { useEffect, useMemo, useState } from 'react'
import type { Lang } from '../core/engine/types'
import { getCharacter, getWeapon } from '../core/engine/registry'
import { SLOTS, type LibArt, type Library } from '../core/library/types'
import setsJson from '../data/artifactSets.json'
import { ArtifactIcon, imgUrl, Tile } from './icons'
import { fmtShort } from './i18n'
import { useBackdropClose } from './backdrop'
import { useNarrow } from './narrow'
import { Sheet } from './Sheet'
import { useSavedTeams } from './savedTeams'
import { charBuilds, compareBuilds, type CompareResult, type CompareScene } from './compareBuilds'
import { buildTitle } from '../pages/LibBuilds'
import './compareBuilds.css'

const SETS = setsJson as unknown as Record<string, { name: Record<Lang, string> }>

/** the set bonuses of a build's pieces, as words: «4 Охотник Марешосси», «2 + 2» */
function setsWord(pieces: (LibArt | undefined)[], lang: Lang): string {
  const n: Record<string, number> = {}
  for (const a of pieces) if (a) n[a.setKey] = (n[a.setKey] ?? 0) + 1
  const on = Object.entries(n).filter(([, k]) => k >= 2).sort((a, b) => b[1] - a[1])
  if (!on.length) return lang === 'ru' ? 'без бонуса набора' : 'no set bonus'
  return on.map(([k, c]) => `${c >= 4 ? 4 : 2} ${SETS[k]?.name[lang] ?? k}`).join(' + ')
}

export function BuildCompare({ lang, lib, charId, focus }: { lang: Lang; lib: Library; charId: string; focus?: string }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const builds = useMemo(() => charBuilds(lib, charId), [lib, charId])
  const charKey = builds[0]?.charKey
  const saved = useSavedTeams()
  const teams = useMemo(() => saved.filter((x) => x.team.members.some((m) => m.key === charKey)), [saved, charKey])
  const [scene, setScene] = useState('solo')
  const [res, setRes] = useState<CompareResult | null>(null)
  useEffect(() => {
    let live = true
    setRes(null)
    const team = teams.find((x) => x.id === scene)
    const sc: CompareScene = team ? { kind: 'team', team } : { kind: 'solo' }
    // (after a paint: the gcsim run and the simulations hold the page for a moment)
    const id = setTimeout(() => { void compareBuilds(lib, builds, sc, lang).then((r) => { if (live) setRes(r) }, () => { if (live) setRes({ error: 'failed' }) }) }, 30)
    return () => { live = false; clearTimeout(id) }
  }, [lib, builds, scene, teams, lang])

  if (!builds.length) return null
  const err = res && 'error' in res ? res.error : undefined
  const rows = res && 'rows' in res ? res.rows : []
  const best = rows[0]?.value ?? 0
  const errText: Record<string, string> = {
    notInGcsim: t('This character is not in gcsim: no standard rotation to run alone. A saved team works.', 'Этого персонажа нет в gcsim: стандартную ротацию на нём одном не прогнать. Сравнить можно в сохранённом отряде.'),
    gearNotInGcsim: t('gcsim lacks the weapon or set of every build', 'В gcsim нет оружия или набора ни одной из сборок'),
    failed: t('gcsim could not run the standard rotation', 'gcsim не смог прогнать стандартную ротацию'),
    noRotation: t('This team has no rotation yet', 'У этого отряда ещё нет ротации'),
    noBuilds: t('No build of this character can be put together', 'Ни одну сборку этого персонажа не собрать'),
  }
  return (
    <div className="cmp">
      <label className="cmp-scene">
        <span>{t('Compared', 'Сравнение')}</span>
        <select value={scene} onChange={(e) => setScene(e.target.value)}>
          <option value="solo">{t('Solo (standard rotation)', 'Сам по себе (стандартная ротация)')}</option>
          {teams.map((x) => <option key={x.id} value={x.id}>{t('In the team ', 'В отряде ')}«{x.name}»</option>)}
        </select>
      </label>
      {!res && <p className="cmp-wait">{scene === 'solo' ? t('Standard rotation in gcsim…', 'Стандартная ротация в gcsim…') : t('Working it out…', 'Считаю…')}</p>}
      {err && <p className="cmp-err">{errText[err] ?? err}</p>}
      {rows.length > 0 && <div className="cmp-cols" aria-hidden="true"><span>{t('Build', 'Сборка')}</span><span>{t('of the best', 'от лучшей')}</span><span>{scene === 'solo' ? t('own damage', 'свой урон') : t('team damage', 'урон отряда')}</span></div>}
      {rows.length > 0 && (
        <ol className="cmp-list">
          {rows.map((r, k) => {
            const b = r.build
            const w = b.weaponId ? lib.weapons.find((x) => x.id === b.weaponId) : undefined
            const pieces = SLOTS.map((s) => (b.arts[s] ? lib.arts.find((a) => a.id === b.arts[s]) : undefined))
            const pct = best > 0 ? r.value / best : 0
            return (
              <li key={b.id} className={`${b.id === focus ? 'on' : ''} ${k === 0 ? 'best' : ''}`}>
                <span className="cmp-rank">{k + 1}</span>
                <span className="cmp-gear">
                  {w ? <Tile src={imgUrl('w', w.key)} rarity={(getWeapon(w.key) as unknown as { rarity?: number }).rarity ?? 4} size={30} /> : <span className="tile none" style={{ width: 30, height: 30 }} />}
                  {pieces.map((a, i) => (a ? <ArtifactIcon key={i} set={a.setKey} slot={SLOTS[i]} size={26} /> : <span key={i} className="cmp-hole" />))}
                </span>
                <span className="cmp-name">
                  <b>{buildTitle(b, lang)}{b.ingame && <small className="cmp-badge">{t('in game', 'в игре')}</small>}</b>
                  <small>{setsWord(pieces, lang)}</small>
                </span>
                <span className="cmp-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, pct * 100)}%` }} /></span>
                <span className="cmp-pct">{(pct * 100).toFixed(1)}%</span>
                <span className="cmp-val">{fmtShort(r.value, lang)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/** «Сравнить» from a build: the character's builds in a window (a sheet on a phone) */
export function BuildCompareDialog({ lang, lib, charId, focus, onClose }: { lang: Lang; lib: Library; charId: string; focus?: string; onClose: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const narrow = useNarrow()
  const backdrop = useBackdropClose(onClose)
  const ch = lib.chars.find((x) => x.id === charId)
  const key = charBuilds(lib, charId)[0]?.charKey ?? ch?.key ?? ''
  const name = key ? getCharacter(key).name[lang] : ''
  const title = `${t('Builds compared', 'Сравнение сборок')}: ${name}`
  if (narrow) return <Sheet className="cmp-sheet" label={title} title={<b>{title}</b>} onClose={onClose}><BuildCompare lang={lang} lib={lib} charId={charId} focus={focus} /></Sheet>
  return (
    <div className="import-dialog" role="dialog" aria-modal="true" aria-label={title} {...backdrop}>
      <div className="import-box cmp-box">
        <header className="cmp-head" style={{ backgroundImage: `linear-gradient(90deg, rgba(24,19,46,.95) 0%, rgba(24,19,46,.75) 60%, rgba(24,19,46,.45) 100%), url(${imgUrl('n', key)})` }}>
          <Tile src={imgUrl('c', key)} rarity={key ? getCharacter(key).rarity : 5} size={48} />
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label={t('Close', 'Закрыть')}>✕</button>
        </header>
        <div className="cmp-body"><BuildCompare lang={lang} lib={lib} charId={charId} focus={focus} /></div>
      </div>
    </div>
  )
}
