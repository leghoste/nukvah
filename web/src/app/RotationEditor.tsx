// The rotation's actions, edited before any run (Max's design of 6 Dec 2026): a character is picked by portrait and
// stays picked while their actions are added; every action shows its length from gcsim's frame data, what the next
// action cuts off its animation, and the pauses between them (swaps, waits for a cooldown, with Normal Attacks
// offered to fill a wait); a scale bar shows the whole rotation in time. gcsim's run is what counts; this is the
// estimate before it (core/gcsim/estimate.ts).
import { useMemo, useState } from 'react'
import { imgUrl } from './icons'
import { Sheet } from './Sheet'
import type { Lang, TeamCtx } from '../core/engine/types'
import type { GcsimAction } from '../core/gcsim/config'
import { getCharacter, getWeapon } from '../core/engine/registry'
import { computeTeamStats } from '../core/engine/aggregate'
import { atkSpdOf } from '../core/engine/atkSpd'
import artifactSets from '../data/artifactSets.json'
import { bowForm, bowOptions, expandForm, formOptions, formsOf, isFormOption } from '../core/gcsim/forms'
import { baseOf, estimate, fillFor, hitsOf, paramOf, walkSaving, WALK_MIN, withoutParam, withParam, type CutBy, type EstOpts, type Variable } from '../core/gcsim/estimate'
import gcsimActions from '../data/gcsimActions.json'

export const ACTS: { a: string; en: string; ru: string }[] = [
  { a: 'skill', en: 'E', ru: 'E' }, { a: 'skill[hold=1]', en: 'hold E', ru: 'E (удерж.)' }, { a: 'burst', en: 'Q', ru: 'Q' },
  { a: 'attack', en: 'N1', ru: 'N1' }, { a: 'attack:2', en: 'N2', ru: 'N2' }, { a: 'attack:3', en: 'N3', ru: 'N3' },
  { a: 'attack:4', en: 'N4', ru: 'N4' }, { a: 'attack:5', en: 'N5', ru: 'N5' }, { a: 'attack:6', en: 'N6', ru: 'N6' }, { a: 'charge', en: 'CA', ru: 'заряж.' },
  { a: 'aim', en: 'aim', ru: 'прицел' }, { a: 'high_plunge', en: 'plunge', ru: 'падение' }, { a: 'low_plunge', en: 'low plunge', ru: 'низкое падение' },
  { a: 'dash', en: 'dash', ru: 'рывок' }, { a: 'jump', en: 'jump', ru: 'прыжок' }, { a: 'walk', en: 'walk', ru: 'шаг' },
]
/** the action as the list of moves names it: parameters other than a Skill's hold left out (`charge[ticks=3]` is a Charged Attack) */
const plainOf = (a: string) => { const b = a.replace(/\[[^\]]*\]/, ''); return /^skill\[.*hold=[1-9]/.test(a) ? 'skill[hold=1]' : b }
export const actLabel = (a: string, lang: Lang, key?: string): string => {
  // (gcsim's `charge:3` is the move three times, as a preset's script may write it; `attack:3` is the string to N3)
  const rep = /^([a-z_]+):(\d+)$/.exec(a)
  if (rep && rep[1] !== 'attack') return `${actLabel(rep[1], lang, key)} ×${rep[2]}`
  return (key ? bowForm(key, a)?.short?.[lang] : undefined) ?? ACTS.find((x) => x.a === a || x.a === plainOf(a))?.[lang] ?? a
}
// what gcsim implements per character (data/gcsimActions.json, written by the action audit): the editor offers only that
type Caps = { charge: 0 | 1 | 2; aim: 0 | 1; hold: 0 | 1; high: string; low: string }
export const CAPS = (gcsimActions as unknown as { chars: Record<string, Caps> }).chars
/** false: gcsim has no such action for this character (a bow has `aim` for its Charged Attack, many have no plunge) */
export function gcsimAllows(key: string, a: string): boolean {
  const c = CAPS[key]
  if (!c) return true
  const k = a.replace(/[:[].*$/, '')
  if (k === 'charge') return c.charge > 0
  if (k === 'aim') return !!c.aim
  if (k === 'high_plunge') return c.high !== ''
  if (k === 'low_plunge') return c.low !== ''
  if (a.startsWith('skill[hold')) return !!c.hold
  return true
}
const shortName = (n: string) => { const w = n.split(' '); if (n.length <= 10) return n; return /^(Shogun|Сёгун)$/.test(w.at(-1)!) ? w[0] : w.at(-1)! }
type Group = 'skill' | 'burst' | 'attack' | 'move'
const GROUPS: { g: Group; en: string; ru: string }[] = [
  { g: 'skill', en: 'Skill', ru: 'Навык' }, { g: 'burst', en: 'Burst', ru: 'Взрыв' }, { g: 'attack', en: 'Attacks', ru: 'Атаки' }, { g: 'move', en: 'Movement', ru: 'Движение' },
]

export function RotationEditor({ ctx, lang, eleColor, narrow, acts, onEdit, runSeconds, measured }: {
  ctx: TeamCtx
  lang: Lang
  eleColor: Record<string, string>
  narrow: boolean
  acts: GcsimAction[]
  onEdit: (next: GcsimAction[]) => void
  /** gcsim's length of the rotation once run (seconds), to set beside the estimate */
  runSeconds?: number
  /** frames each action took in gcsim's last run of this very list (lengths of variable actions come from it) */
  measured?: (number | undefined)[]
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const sec = (f: number) => (f / 60).toFixed(1).replace('.', lang === 'ru' ? ',' : '.')
  const keys = ctx.members.map((m) => m.key)
  const cons = ctx.members.map((m) => m.constellation)
  const forms = useMemo(() => formsOf(acts, keys, cons), [JSON.stringify(acts), keys.join('|'), cons.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  // (gear that cuts cooldowns: Sacrificial weapons, Thundering Fury, the Gambler; opponents for Xiao's C6)
  // (and each member's ATK SPD on the field, with the team's conditions as they are set: Normal Attacks go faster)
  const atkSpd = useMemo(() => ctx.members.map((_, i) => atkSpdOf(computeTeamStats({ ...ctx, active: i }).total[i])), [JSON.stringify([ctx.members, ctx.conds, ctx.counts])]) // eslint-disable-line react-hooks/exhaustive-deps
  const opts: EstOpts = useMemo(() => ({ gear: ctx.members.map((m) => ({ weapon: m.weapon.key, refinement: m.weapon.refinement, sets: m.artifacts.sets })), enemies: ctx.enemy.count ?? 1, atkSpd }),
    [JSON.stringify(ctx.members.map((m) => [m.weapon.key, m.weapon.refinement, m.artifacts.sets])), ctx.enemy.count, atkSpd.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const est = useMemo(() => estimate(acts, keys, cons, forms, measured, opts), [forms, measured, opts]) // eslint-disable-line react-hooks/exhaustive-deps
  // the action whose length is being set (variable actions with a gcsim parameter)
  const [lenAt, setLenAt] = useState<number | null>(null)
  const setLen = (i: number, v: Variable, value: number | null) => {
    const p = v.param!
    const next = acts.map((x, j) => (j !== i ? x : { ...x, a: value === null ? withoutParam(x.a, p.key) : withParam(x.a, p.key, value) }))
    // (gcsim does not let a Judgment cut short be followed by another Charged Attack: a dash ends it first)
    const after = next[i + 1]
    if (p.key === 'ticks' && value !== null && after?.member === next[i].member && after.a.startsWith('charge')) next.splice(i + 1, 0, { member: next[i].member, a: 'dash' })
    onEdit(next)
  }
  // the length control of a variable action: its parameter on a slider, gcsim's own length back with ↺
  const lenControl = (i: number) => {
    const v = est.steps[i]?.variable
    if (!v?.param) return null
    const p = v.param, cur = paramOf(acts[i].a, p.key)
    const val = cur ?? p.def
    // (Russian counts: 1 тик, 3 тика, 5 тиков)
    const ru = (n: number, [one, few, many]: string[]) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many)
    const unit = p.key === 'ticks' ? (lang === 'ru' ? ru(val, ['тик', 'тика', 'тиков']) : val === 1 ? 'tick' : 'ticks')
      : p.key === 'bullets' ? (lang === 'ru' ? ru(val, ['пуля', 'пули', 'пуль']) : val === 1 ? 'shell' : 'shells') : p.label[lang]
    const shown = p.seconds ? `${sec(val)} ${t('s', 'с')}` : `${val} ${unit}`
    return (
      <div className="len-edit" onClick={(e) => e.stopPropagation()}>
        <label>
          <span>{t('Length', 'Длина')}: <b>{shown}</b>{p.seconds ? '' : ` · ${sec(p.frames(val))} ${t('s', 'с')}`}</span>
          <input type="range" min={p.min} max={p.max} step={p.step} value={val} onChange={(e) => setLen(i, v, +e.target.value)} />
        </label>
        {cur !== undefined && <button className="ghost" onClick={() => setLen(i, v, null)} title={t('gcsim decides the length as the fight goes', 'длину решает gcsim по ходу боя')}>↺ {t('as gcsim decides', 'как решит gcsim')}</button>}
      </div>
    )
  }
  const labelAt = (i: number) => forms[i]?.short?.[lang] ?? actLabel(acts[i].a, lang, keys[acts[i].member])
  // the picked character stays picked while actions are added (the last one's character at first)
  const [pick, setPick] = useState(() => acts.at(-1)?.member ?? 0)
  const who = Math.min(pick, keys.length - 1)
  const [dragOver, setDragOver] = useState<number | null>(null)
  // phones: a tap on an action opens its moves in a sheet (the small arrows are no finger's size, and dragging does not work on touch)
  const [chip, setChip] = useState<number | null>(null)

  // appending: gcsim wants a Normal Attack right before the Charged Attack of swords, polearms and a few catalysts (N1C)
  const append = (member: number, a: string | string[]) => {
    const out = [...acts]
    for (const x of typeof a === 'string' ? [a] : a) {
      const last = out.at(-1)
      const needsAttack = x === 'charge' && CAPS[keys[member]]?.charge === 2 && !(last && last.member === member && last.a.startsWith('attack'))
      out.push(...(needsAttack ? [{ member, a: 'attack' }] : []), { member, a: x })
    }
    onEdit(out)
  }
  const move = (i: number, d: number) => { const o = [...acts]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; onEdit(o) }
  // (an N1 that gcsim needs before this character's Charged Attack)
  const n1ForCa = (i: number) => acts[i].a === 'attack' && acts[i + 1]?.member === acts[i].member && acts[i + 1].a === 'charge' && CAPS[keys[acts[i].member]]?.charge === 2

  // the picked character's actions: E, Q, the Normal Attack string, the Charged Attack (a bow's by charge level),
  // plunges and movement gcsim has for them, and their own forms (each adds what it needs first)
  const buttons = useMemo(() => {
    const k = keys[who]
    if (!k) return []
    const out: { id: string; label: string; title?: string; group: Group; frames: number; save?: boolean }[] = []
    const lenOf = (adds: string[]) => estimate([...acts, ...adds.map((a) => ({ member: who, a }))], keys, cons, undefined, undefined, opts).steps.at(-1)?.full ?? 0
    const plain = (a: string, group: Group, label?: string, title?: string) => { if (gcsimAllows(k, a)) out.push({ id: a, label: label ?? actLabel(a, lang, k), title, group, frames: lenOf([a]) }) }
    plain('skill', 'skill'); plain('skill[hold=1]', 'skill')
    plain('burst', 'burst')
    for (let n = 1; n <= Math.min(6, hitsOf(k)); n++) plain(n === 1 ? 'attack' : `attack:${n}`, 'attack')
    if (CAPS[k]?.aim) for (const o of bowOptions(k)) out.push({ id: o.id, label: bowForm(k, o.id)?.short?.[lang] ?? o.label[lang], title: o.title?.[lang], group: 'attack', frames: lenOf([o.id]) })
    else plain('charge', 'attack')
    plain('high_plunge', 'move'); plain('low_plunge', 'move'); plain('dash', 'move'); plain('jump', 'move')
    // walk cancel: only right after this character's action that a walk ends sooner (gcsim's cancel tables; most
    // have no such entry, so a walk would wait the whole animation and save nothing)
    const last = acts.at(-1)
    if (last?.member === who) {
      const save = walkSaving(acts, keys, cons, acts.length - 1, opts)
      if (save >= WALK_MIN) out.push({ id: 'walk', label: actLabel('walk', lang), group: 'move', frames: save, save: true,
        title: t(`Walk cancel: a step ends «${actLabel(last.a, lang, k)}» ${sec(save)} s sooner (gcsim's frames)`, `Отмена шагом: шаг обрывает «${actLabel(last.a, lang, k)}» на ${sec(save)} с раньше (по кадрам gcsim)`) })
    }
    for (const o of formOptions(k)) {
      const adds = expandForm(acts, keys, cons, who, o.id)
      const next = [...acts, ...adds.map((a) => ({ member: who, a }))]
      const f = formsOf(next, keys, cons).at(-1)
      const group: Group = o.id.startsWith('burst') ? 'burst' : o.label.en.startsWith('E') ? 'skill' : 'attack'
      out.push({ id: o.id, label: f?.short?.[lang] ?? o.label[lang].split(':')[0], title: o.label[lang], group, frames: lenOf(adds) })
    }
    return out
  }, [who, keys.join('|'), cons.join('|'), lang, JSON.stringify(acts), opts]) // eslint-disable-line react-hooks/exhaustive-deps
  const add = (id: string) => append(who, isFormOption(id) ? expandForm(acts, keys, cons, who, id) : id)

  const pauses = est.swaps + est.waits
  const off = runSeconds ? est.total / 60 / runSeconds - 1 : 0
  const cdName = (i: number) => (est.steps[i].waitFor === 'skill' ? 'E' : est.steps[i].waitFor === 'burst' ? 'Q' : labelAt(i))
  const elem = (i: number) => eleColor[getCharacter(keys[acts[i].member]).element]
  const setName = (k: string) => (artifactSets as unknown as Record<string, { name: Record<Lang, string> }>)[k]?.name[lang] ?? k
  /** what may cut a wait short: a Sacrificial weapon by chance, or gear the estimate does not follow */
  const cutText = (x: CutBy) => (x.kind === 'sacrificial'
    ? t(`${getWeapon(x.weapon).name.en}: ${Math.round(x.p * 100)}% chance it ends right after the previous Skill's hit (once per ${x.icd / 60} s; in gcsim's run as it falls)`,
      `${getWeapon(x.weapon).name.ru}: ${Math.round(x.p * 100)}% что откат снимется сразу после попадания прошлого навыка (раз в ${x.icd / 60} с; в прогоне gcsim как выпадет)`)
    : x.kind === 'thunderingFury' ? t(`${setName('ThunderingFury')}: 1 s shorter per Electro reaction (once per 0.8 s)`, `${setName('ThunderingFury')}: на 1 с короче за каждую электро-реакцию (раз в 0,8 с)`)
      : t(`${setName('Gambler')}: ends when an opponent is defeated (once per 15 s)`, `${setName('Gambler')}: снимается, когда побеждён враг (раз в 15 с)`))
  return (
    <div className="actions-edit flat">
      <p className="est-line">
        ≈ <b>{sec(est.total)} {t('s', 'с')}</b> {est.steps.some((x) => x.fromRun) ? t('by gcsim’s frame data, variable lengths from its run', 'по кадрам gcsim, переменные длины из прогона') : t('by gcsim’s frame data, before a run', 'по кадрам gcsim, до запуска')}
        {est.cut > 0 && <> · {t('cancels cut', 'отмены срезали')} <span className="est-cut">{sec(est.cut)} {t('s', 'с')}</span></>}
        {pauses > 0 && <> · {t('pauses', 'паузы')} <span className="est-wait">{sec(pauses)} {t('s', 'с')}</span>
          {est.waitsAvg < est.waits - 3 && <span title={t('Sacrificial weapons may end a cooldown at once: the pauses on average with their chance', 'Церемониальное оружие может сразу снять откат: паузы в среднем с учётом шанса')}> ({t('on average', 'в среднем')} {sec(est.swaps + est.waitsAvg)} {t('s', 'с')})</span>}</>}
        {est.steps.some((x) => x.variable && !x.fromRun) && <> · <span className="est-var" title={t('Their length is decided as the fight goes: a typical one is counted until a run, then gcsim’s', 'Их длину решает бой: до запуска взята типичная, после запуска из прогона gcsim')}>≈ {est.steps.filter((x) => x.variable && !x.fromRun).length} {t('of variable length', 'переменной длины')}</span></>}
        {runSeconds !== undefined && <> · gcsim: <b className={Math.abs(off) > 0.05 ? 'est-off' : undefined} title={Math.abs(off) > 0.05 ? t('The estimate is more than 5% off gcsim’s run (energy, timers, hitlag)', 'Оценка расходится с прогоном gcsim больше чем на 5% (энергия, таймеры, хитлаг)') : undefined}>{runSeconds.toFixed(1).replace('.', lang === 'ru' ? ',' : '.')} {t('s', 'с')}</b></>}
      </p>

      <div className="act-picker">
        <div className="act-faces">
          {keys.map((k, i) => (
            <button key={i} className={i === who ? 'on' : undefined} onClick={() => setPick(i)} aria-pressed={i === who}>
              <img src={imgUrl('s', k)} alt="" width={44} height={44} />
              <span>{shortName(getCharacter(k).name[lang])}</span>
            </button>
          ))}
        </div>
        <div className="act-groups">
          {GROUPS.map(({ g, en, ru }) => {
            const bs = buttons.filter((b) => b.group === g)
            if (!bs.length) return null
            return (
              <div key={g} className="act-group">
                <span>{t(en, ru)}</span>
                <div>
                  {bs.map((b) => (
                    <button key={b.id} className={isFormOption(b.id) ? 'form' : undefined} title={b.title} style={isFormOption(b.id) ? { borderColor: eleColor[getCharacter(keys[who]).element] } : undefined} onClick={() => add(b.id)}>
                      {b.label} <small className={b.save ? 'save' : undefined}>{b.save ? '−' : ''}{sec(b.frames)}</small>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        <p className="act-hint">{t('The character stays picked: their actions go to the end one after another. Times are without a cancel by the next action.', 'Персонаж остаётся выбранным: его действия добавляются в конец подряд. Время у кнопки указано без отмены следующим действием.')}</p>
      </div>

      {!narrow && est.total > 0 && (
        <>
          <div className="est-bar" role="img" aria-label={t('The rotation to scale', 'Ротация в масштабе времени')}>
            {est.steps.map((s, i) => (
              <span key={i} style={{ display: 'contents' }}>
                {s.swap > 0 && <i className="swap" style={{ flexGrow: s.swap }} />}
                {s.wait > 0 && <i className="wait" style={{ flexGrow: s.wait }} title={`${t('waits for', 'ждёт')} ${cdName(i)}: ${sec(s.wait)} ${t('s', 'с')}`} />}
                <i className={s.variable ? 'var' : undefined} style={{ flexGrow: s.dur, background: elem(i) }} title={`${getCharacter(keys[acts[i].member]).name[lang]} ${labelAt(i)}: ${sec(s.dur)} ${t('s', 'с')}${s.variable ? ` · ≈ ${s.variable.why[lang]}` : ''}`}>
                  {s.cut >= 3 && <b className="cut" style={{ width: `${Math.min(100, (s.cut / Math.max(1, s.dur)) * 100)}%` }} />}
                </i>
              </span>
            ))}
          </div>
          <div className="est-axis">
            {Array.from({ length: Math.floor(est.total / 300) + 1 }, (_, k) => (
              <span key={k} style={{ left: `${(k * 300 / est.total) * 100}%` }}>{k * 5} {t('s', 'с')}</span>
            ))}
          </div>
          <p className="est-legend">
            <span><i style={{ background: eleColor[getCharacter(keys[0]).element] }} />{t('actions (element colour)', 'действия (цвет стихии)')}</span>
            <span><i className="swap" />{t('character swap', 'смена персонажа')}</span>
            <span><i className="wait" />{t('waiting for a cooldown', 'ожидание отката')}</span>
            <span><i className="cut" />{t('cut off by a cancel', 'срезано отменой')}</span>
          </p>
        </>
      )}

      <ol>
        {acts.flatMap((x, i) => {
          const s = est.steps[i]
          const c = getCharacter(keys[x.member])
          const seg = i === 0 || acts[i - 1].member !== x.member
          const items = []
          if (i > 0 && seg) items.push(<li key={'s' + i} className="sep swap" title={t('Character swap', 'Смена персонажа')}>⇄ {sec(s.swap)} {t('s', 'с')}</li>)
          if (s.wait > 0) {
            items.push(<li key={'w' + i} className="sep wait">⏳ {sec(s.wait)} {t('s', 'с')}: {s.waitFor === 'field'
              ? t(`${getCharacter(keys[acts[i - 1].member]).name.en} cannot leave the field before the state ends`, `${getCharacter(keys[acts[i - 1].member]).name.ru} не может уйти с поля до конца состояния`)
              : <>{t('cooldown of', 'откат')} «{cdName(i)}»</>}{s.cutBy?.map((x) => <span key={x.kind} className="cut-by"> · {cutText(x)}</span>)}</li>)
            const fill = fillFor(acts, keys, cons, i, opts)
            if (fill) items.push(
              <li key={'f' + i} className="sugg">
                <button onClick={() => onEdit([...acts.slice(0, i), ...fill.a.map((a) => ({ member: x.member, a })), ...acts.slice(i)])} title={t('Insert before it: the rotation gets no longer', 'Вставить перед ним: ротация не станет длиннее')}>
                  {t('fill:', 'заполнить:')} <b>{fill.a.map((a) => actLabel(a, lang)).join(' + ')}</b> {sec(fill.frames)} {t('s', 'с')} <u>{t('+ insert', '+ вставить')}</u>
                </button>
              </li>,
            )
          }
          if (seg) items.push(<li key={'p' + i} className="seg-face"><img className="side" src={imgUrl('s', keys[x.member])} alt={c.name[lang]} title={c.name[lang]} width={26} height={26} /></li>)
          const auto = n1ForCa(i)
          items.push(
            <li key={i} style={{ borderColor: eleColor[c.element] }} draggable={!narrow}
              className={[dragOver === i ? 'drop' : chip === i ? 'picked' : '', auto ? 'auto' : '', s.variable ? 'var' : ''].filter(Boolean).join(' ') || undefined}
              onClick={narrow ? () => setChip(i) : undefined}
              title={[forms[i]?.name?.[lang], s.free ? t('takes no cooldown', 'без отката') : '', auto ? t('needed before the Charged Attack', 'нужна перед заряженной') : '', s.drops !== undefined ? t(`Sourcewater Droplets taken: ${s.drops}`, `взято Капель источника: ${s.drops}`) : '', s.cut >= 3 ? t(`${sec(s.dur + s.cut)} s on its own; the next action cuts ${sec(s.cut)} s`, `${sec(s.dur + s.cut)} с само по себе; следующее действие срезает ${sec(s.cut)} с`) : ''].filter(Boolean).join(' · ') || undefined}
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move' }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(i) }}
              onDragLeave={() => setDragOver((d) => (d === i ? null : d))}
              onDrop={(e) => {
                e.preventDefault(); setDragOver(null)
                const from = +e.dataTransfer.getData('text/plain')
                if (Number.isNaN(from) || from === i) return
                const o = [...acts]; const [x0] = o.splice(from, 1); o.splice(i, 0, x0); onEdit(o)
              }}>
              <b>{labelAt(i)}</b>
              <small>{sec(s.dur)} {t('s', 'с')}</small>
              {s.variable && (
                <button className={`var-badge${s.fromRun ? ' run' : ''}`} disabled={!s.variable.param}
                  title={`${s.variable.why[lang]}${s.fromRun ? t(' · length from gcsim’s run', ' · длина из прогона gcsim') : t(' · a typical length until a run', ' · до запуска типичная длина')}${s.variable.param ? t(' · click to set it', ' · нажать, чтобы задать') : ''}`}
                  onClick={(e) => { if (narrow) return; e.stopPropagation(); if (s.variable?.param) setLenAt(lenAt === i ? null : i) }}>{s.fromRun ? '≈✓' : '≈'}</button>
              )}
              {lenAt === i && !narrow && lenControl(i)}
              {s.cut >= 3 && <span className="cut">−{sec(s.cut)}</span>}
              {auto && <small className="why">{t('before CA', 'перед заряж.')}</small>}
              <span className="ctl">
                <button aria-label={t('earlier', 'раньше')} onClick={() => move(i, -1)} disabled={i === 0}>◀</button>
                <button aria-label={t('later', 'позже')} onClick={() => move(i, 1)} disabled={i === acts.length - 1}>▶</button>
                <button aria-label={t('repeat', 'повторить')} onClick={() => onEdit([...acts.slice(0, i + 1), x, ...acts.slice(i + 1)])}>⧉</button>
                <button aria-label={t('delete', 'удалить')} onClick={() => onEdit(acts.filter((_, j) => j !== i))} disabled={acts.length === 1}>✕</button>
              </span>
            </li>,
          )
          // (a walk cancel before the character's next action, where it saves at least 0.1 s)
          const after = acts[i + 1]
          if (after && after.member === x.member && baseOf(x.a) !== 'walk' && baseOf(after.a) !== 'walk') {
            const save = walkSaving(acts, keys, cons, i, opts)
            if (save >= 6) items.push(
              <li key={'k' + i} className="sugg">
                <button onClick={() => onEdit([...acts.slice(0, i + 1), { member: x.member, a: 'walk' }, ...acts.slice(i + 1)])} title={t('A step right after it cuts its animation short (gcsim’s frames)', 'Шаг сразу после него обрывает анимацию (по кадрам gcsim)')}>
                  {t('walk cancel:', 'отмена шагом:')} <b>−{sec(save)} {t('s', 'с')}</b> <u>{t('+ insert', '+ вставить')}</u>
                </button>
              </li>,
            )
          }
          return items
        })}
      </ol>

      {chip !== null && acts[chip] && (() => {
        const x = acts[chip]
        const c = getCharacter(keys[x.member])
        const to = (j: number) => setChip(j)
        return (
          <Sheet onClose={() => setChip(null)} label={t('Action', 'Действие')} className="act-sheet"
            title={<><img src={imgUrl('s', keys[x.member])} alt="" width={30} height={30} /><b>{c.name[lang]} · {labelAt(chip)}</b><small>{chip + 1} / {acts.length}</small></>}>
            {est.steps[chip]?.variable && <p className="len-why">≈ {est.steps[chip].variable!.why[lang]}</p>}
            {lenControl(chip)}
            <div className="act-moves">
              <button disabled={chip === 0} onClick={() => { move(chip, -1); to(chip - 1) }}>◀ {t('Earlier', 'Раньше')}</button>
              <button disabled={chip === acts.length - 1} onClick={() => { move(chip, 1); to(chip + 1) }}>{t('Later', 'Позже')} ▶</button>
              <button className="ghost" onClick={() => { onEdit([...acts.slice(0, chip + 1), x, ...acts.slice(chip + 1)]); to(chip + 1) }}>⧉ {t('Repeat', 'Повторить')}</button>
              <button className="ghost danger" disabled={acts.length === 1} onClick={() => { onEdit(acts.filter((_, j) => j !== chip)); setChip(null) }}>✕ {t('Delete', 'Удалить')}</button>
            </div>
          </Sheet>
        )
      })()}
    </div>
  )
}
