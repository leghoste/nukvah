// The slot's stat mode (KQM · Stats · Mine) and the Stats mode's inputs: the numbers of the game's character screen.
// Spec: specs/spec-stats-library.md §2. The engine side is core/engine/screen.ts.
import { useState } from 'react'
import type { Lang, MemberInput } from '../core/engine/types'
import { DMG_KEYS, modeOf, screenOf, whiteOf, withScreen, type StatMode } from '../core/engine/screen'
import { getCharacter } from '../core/engine/registry'
import { recFor } from '../core/recs'
import { fmtStat, STAT_LABEL } from './i18n'
import { StatIcon } from './icons'
import { WithBreakdown } from './StatBreakdown'

/** phones: the names the build cards already use (КШ, КУ, ВЭ, МС), so a label is never cut to "Шанс к…" */
const STAT_SHORT: Record<string, Record<Lang, string>> = {
  hp: { en: 'HP', ru: 'HP' }, atk: { en: 'ATK', ru: 'Атака' }, def: { en: 'DEF', ru: 'Защита' }, eleMas: { en: 'EM', ru: 'МС' },
  critRate_: { en: 'CR', ru: 'КШ' }, critDMG_: { en: 'CD', ru: 'КУ' }, enerRech_: { en: 'ER', ru: 'ВЭ' }, heal_: { en: 'Healing', ru: 'Лечение' },
  pyro_dmg_: { en: 'Pyro', ru: 'Пиро' }, hydro_dmg_: { en: 'Hydro', ru: 'Гидро' }, electro_dmg_: { en: 'Electro', ru: 'Электро' },
  cryo_dmg_: { en: 'Cryo', ru: 'Крио' }, anemo_dmg_: { en: 'Anemo', ru: 'Анемо' }, geo_dmg_: { en: 'Geo', ru: 'Гео' },
  dendro_dmg_: { en: 'Dendro', ru: 'Дендро' }, physical_dmg_: { en: 'Physical', ru: 'Физ. урон' },
}
import { useLibrary } from './useLibrary'
import { useNarrow } from './narrow'
import { saveSlot, slotChanges } from '../core/library/sync'
import { buildToMember } from '../core/library/build'
import type { Build, Library } from '../core/library/types'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'

const weaponsData = weaponsJson as unknown as Record<string, { name: Record<Lang, string> }>
const setNames = setsJson as unknown as Record<string, { name: Record<Lang, string> }>
/** the library's builds for a character, "As in the game" first */
const buildsFor = (lib: Library | null, key: string): Build[] => (lib ? lib.builds.filter((b) => b.charKey === key).sort((a, b) => Number(!!b.ingame) - Number(!!a.ingame)) : [])
const fromBuild = (b: Build, lib: Library, m: MemberInput): MemberInput | null => { const s = buildToMember(b, lib, m.weapon); return s ? { ...s.member, buildId: b.id, buildRev: b.rev } : null }

const T = {
  kqm: { en: 'KQM', ru: 'KQM' }, kqmHint: { en: 'Expert: KQM standard artifacts, 20 liquid substat rolls on top of 2 fixed ones of each', ru: 'Для знающих: артефакты по стандарту KQM, 20 «жидких» роллов поверх 2 фиксированных каждого саба' },
  screen: { en: 'Stats', ru: 'Цифры' }, screenHint: { en: 'Type the numbers of your character screen in the game; the weapon and the set still give their passives', ru: 'Цифры с экрана персонажа в игре; оружие и сет по-прежнему дают пассивки' },
  mine: { en: 'Mine', ru: 'Мои' }, mineHint: { en: 'Your own artifacts (GOOD import); the Allogenes library comes next', ru: 'Свои артефакты (импорт GOOD); библиотека «Аллогены» на подходе' },
  mineOff: { en: 'No build of this character in your library (Allogenes): import your account there', ru: 'В библиотеке («Аллогены») нет сборки этого персонажа: туда сначала импортируется аккаунт' },
  build: { en: 'Build', ru: 'Сборка' }, asInGame: { en: 'as in the game', ru: 'как в игре' },
  snapshot: { en: 'Own artifacts (imported, or a build from another device): their real stats are used', ru: 'Свои артефакты (импорт или сборка с другого устройства): считаются их настоящие статы' },
  unlink: { en: 'To numbers', ru: 'В цифры' }, unlinkHint: { en: 'Keep these numbers in the Stats mode, apart from the library', ru: 'Оставить эти цифры в режиме «Цифры», без связи с библиотекой' },
  missing: { en: 'pieces missing', ru: 'нет кусков' },
  noWeapon: { en: 'the build has no weapon: the recommended one stands in', ru: 'в сборке нет оружия: стоит рекомендованное' },
  changed: { en: 'Changed here', ru: 'Изменено здесь' }, saveTo: { en: 'Save to the build', ru: 'Сохранить в сборку' }, saveNew: { en: 'Save as new', ru: 'Сохранить как новую' },
  updated: { en: 'The build changed in the library.', ru: 'Сборка обновилась в библиотеке.' }, pull: { en: 'Pull it', ru: 'Подтянуть' },
  copy: { en: 'copy', ru: 'копия' },
  follows: { en: 'KQM standard numbers until you change one', ru: 'Цифры стандарта KQM, до первой правки' },
  more: { en: 'More', ru: 'Ещё' },
  white: { en: 'base', ru: 'база' },
  refit: { en: 'The numbers follow the new gear (same artifacts).', ru: 'Цифры пересчитаны под новую экипировку (артефакты те же).' },
  keep: { en: 'Keep my numbers', ru: 'Оставить мои числа' },
  miss: { en: 'cannot reach', ru: 'не сходится' },
  green: { en: 'Artifacts and the rest', ru: 'Артефакты и прочее' },
  inTeam: { en: 'read in this team', ru: 'сняты в этом отряде' },
  inTeamHint: { en: 'The numbers were read with this team in the party: the screen then includes the elemental resonance', ru: 'Цифры сняты, когда этот отряд стоял в группе: тогда на экране учтён элементальный резонанс' },
} as const
const tt = (k: keyof typeof T, lang: Lang) => T[k][lang]

const MAIN = ['hp', 'atk', 'def', 'eleMas', 'critRate_', 'critDMG_', 'enerRech_']
const pct = (k: string) => k.endsWith('_')

/** KQM · Stats · Mine above the artifact block */
export function ModeSwitch({ m, party, lang, onChange }: { m: MemberInput; party: MemberInput[]; lang: Lang; onChange: (m: MemberInput) => void }) {
  const mode = modeOf(m)
  const { lib } = useLibrary()
  const builds = buildsFor(lib, m.key)
  const hasMine = mode === 'mine' || builds.length > 0
  const to = (next: StatMode) => {
    if (next === mode) return
    if (next === 'mine') { const n = lib && builds[0] && fromBuild(builds[0], lib, m); if (n) onChange(n); return }
    const { real: _r, ...art } = m.artifacts; void _r
    if (next === 'kqm') onChange({ ...m, mode: 'kqm', screenLocked: undefined, artifacts: { ...art, liquid: Object.keys(art.liquid).length ? art.liquid : { ...recFor(m.key).liquid } } })
    // from imported artifacts the numbers stay (typed in as they are); from KQM the slot follows KQM until edited
    else if (next === 'screen') onChange(mode === 'mine' ? withScreen(m, screenOf(m, party), party).m : { ...m, mode: 'screen', screenLocked: false, artifacts: { ...art, liquid: Object.keys(art.liquid).length ? art.liquid : { ...recFor(m.key).liquid } } })
  }
  return (
    <div className="mode-switch" role="radiogroup">
      {(['screen', 'kqm', 'mine'] as const).map((k) => (
        <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? 'on' : ''}
          disabled={k === 'mine' && !hasMine} title={k === 'mine' && !hasMine ? tt('mineOff', lang) : tt(`${k}Hint` as keyof typeof T, lang)}
          onClick={() => to(k)}>{tt(k, lang)}</button>
      ))}
    </div>
  )
}

/** the character screen's numbers as inputs (Stats mode) */
export function ScreenInputs({ m, party, lang, onChange, keep, onKeep }: {
  m: MemberInput; party: MemberInput[]; lang: Lang; onChange: (m: MemberInput) => void
  /** the numbers before the last gear change, while the "keep my numbers" offer stands */
  keep: Record<string, number | undefined> | null
  onKeep: () => void
}) {
  const shown = screenOf(m, party)
  const white = whiteOf(m)
  const [more, setMore] = useState(false)
  const [draft, setDraft] = useState<{ k: string; v: string } | null>(null)
  const own = `${getCharacter(m.key).element}_dmg_`
  const extra = ['heal_', own, ...DMG_KEYS.filter((k) => k !== own)]
  const narrow = useNarrow()
  const keys = [...MAIN, ...extra.filter((k) => more || k === own || (shown[k] ?? 0) > 1e-6)]
  // where the last typed numbers could not all be met (a capped converter, contradictory input)
  const [miss, setMiss] = useState<Record<string, number>>({})
  const commit = (k: string, raw: string) => {
    setDraft(null)
    const v = parseFloat(raw.replace(',', '.'))
    if (!Number.isFinite(v)) return
    const val = pct(k) ? v / 100 : v
    if (Math.abs(val - (shown[k] ?? 0)) < (pct(k) ? 5e-5 : 0.5)) return
    const r = withScreen(m, { ...shown, [k]: val }, party)
    setMiss(r.miss)
    onChange(r.m)
  }
  const fmtIn = (k: string) => {
    const v = shown[k] ?? 0
    return pct(k) ? (Math.round(v * 1000) / 10).toString() : Math.round(v).toString()
  }
  return (
    <div className="screen-stats">
      {!m.screenLocked && <p className="screen-note">{tt('follows', lang)}</p>}
      {keep && <p className="screen-note refit">{tt('refit', lang)} <button type="button" className="small ghost" onClick={onKeep}>{tt('keep', lang)}</button></p>}
      <div className="screen-grid">
        {keys.map((k) => {
          const w = k === 'hp' || k === 'atk' || k === 'def' ? white[k] : undefined
          return (
            <WithBreakdown key={k} stat={k} total={shown[k] ?? 0} lang={lang} className="screen-row"
              parts={w !== undefined ? [{ source: 'base', v: w }, { source: 'other', label: tt('green', lang), v: (shown[k] ?? 0) - w }] : []}>
              <label>
                <span><StatIcon stat={k} size={narrow ? 16 : 13} /> {(narrow ? STAT_SHORT[k]?.[lang] : undefined) ?? STAT_LABEL[k]?.[lang] ?? k}</span>
                <input inputMode="decimal" value={draft?.k === k ? draft.v : fmtIn(k)} aria-label={STAT_LABEL[k]?.[lang] ?? k}
                  onFocus={() => setDraft({ k, v: fmtIn(k) })} onChange={(e) => setDraft({ k, v: e.target.value })}
                  onBlur={(e) => commit(k, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
                {pct(k) && <i>%</i>}
              </label>
              {w !== undefined && <small className="white">{tt('white', lang)} {fmtStat(k, w, lang)} <b>+{fmtStat(k, Math.max(0, (shown[k] ?? 0) - w), lang)}</b></small>}
              {miss[k] !== undefined && <small className="warn">{tt('miss', lang)}: {miss[k]! > 0 ? '+' : ''}{fmtStat(k, miss[k]!, lang)}</small>}
            </WithBreakdown>
          )
        })}
      </div>
      <div className="screen-foot">
        <button type="button" className="small ghost" onClick={() => setMore(!more)}>{tt('more', lang)} {more ? '▴' : '▾'}</button>
        {/* the numbers were read with this team: the screen then counts the elemental resonance */}
        <label title={tt('inTeamHint', lang)}><input type="checkbox" checked={!!m.screenInTeam}
          onChange={(e) => { const next = { ...m, screenInTeam: e.target.checked || undefined }; onChange(m.screenLocked ? withScreen(next, shown, party).m : next) }} /> {tt('inTeam', lang)}</label>
      </div>
    </div>
  )
}

/** Mine mode: which library build the slot is, or a snapshot (imported, or a link from another device) */
export function MinePanel({ m, party, lang, onChange, toKqm }: { m: MemberInput; party: MemberInput[]; lang: Lang; onChange: (m: MemberInput) => void; toKqm: () => void }) {
  const { lib, save } = useLibrary()
  const builds = buildsFor(lib, m.key)
  const cur = m.buildId ? builds.find((b) => b.id === m.buildId) : undefined
  const changes = cur && lib ? slotChanges(m, cur, lib) : []
  const stale = cur && m.buildRev !== undefined && cur.rev > m.buildRev
  const keepSlot = async (asNew: boolean) => {
    if (!cur || !lib) return
    const r = saveSlot(lib, cur, m, asNew ? { name: `${cur.name || tt('asInGame', lang)} (${tt('copy', lang)})` } : null)
    await save(r.lib)
    onChange({ ...m, buildId: r.build.id, buildRev: r.build.rev })
  }
  const name = (b: Build) => b.name || (b.ingame ? tt('asInGame', lang) : `${weaponsData[lib?.weapons.find((w) => w.id === b.weaponId)?.key ?? '']?.name[lang] ?? ''}`)
  const missing = cur && lib ? 5 - Object.values(cur.arts).filter((id) => id && lib.arts.some((a) => a.id === id)).length : 0
  return (
    <div className="mine-panel">
      {cur && lib ? (
        <label>{tt('build', lang)}:{' '}
          <select value={cur.id} onChange={(e) => { const b = builds.find((x) => x.id === e.target.value); const n = b && fromBuild(b, lib, m); if (n) onChange(n) }}>
            {builds.map((b) => <option key={b.id} value={b.id}>{name(b)}</option>)}
          </select>
          {missing > 0 && <small className="warn"> {missing} {tt('missing', lang)}</small>}
          <small className="mine-gear">{weaponsData[m.weapon.key]?.name[lang] ?? m.weapon.key} R{m.weapon.refinement}{!cur.weaponId ? ` (${tt('noWeapon', lang)})` : ''}{Object.entries(m.artifacts.sets).map(([k, n]) => ` · ${setNames[k]?.name[lang] ?? k} ${n}`).join('')}</small>
        </label>
      ) : <p className="real-arts">{tt('snapshot', lang)}</p>}
      {stale && lib && cur && <p className="screen-note refit">{tt('updated', lang)} <button type="button" className="small ghost" onClick={() => { const n = fromBuild(cur, lib, m); if (n) onChange(n) }}>{tt('pull', lang)}</button></p>}
      {changes.length > 0 && <p className="screen-note refit">{tt('changed', lang)}{' '}
        <button type="button" className="small ghost" onClick={() => void keepSlot(false)}>{tt('saveTo', lang)}</button>
        <button type="button" className="small ghost" onClick={() => void keepSlot(true)}>{tt('saveNew', lang)}</button></p>}
      <span className="mine-actions">
        <button type="button" className="small ghost" title={tt('unlinkHint', lang)} onClick={() => { const { buildId: _b, ...rest } = m; void _b; onChange(withScreen(rest, screenOf(rest, party), party).m) }}>{tt('unlink', lang)}</button>
        <button type="button" className="small ghost" onClick={toKqm}>KQM</button>
      </span>
    </div>
  )
}
