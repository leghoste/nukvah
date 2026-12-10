// Read-only rotation timeline (stage 3 of the timeline plan): a time axis, one track of hits per character and one
// track per buff / debuff / condition, grouped by type, as the rotation sets them hit by hit. A buff counts for a hit
// only when its window covers the hit's moment, which is how the totals above are computed.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { reactionMarks, type Rotation, type RotationResult } from '../core/engine/rotation'
import type { Lang, TeamCtx } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import buffWindows from '../data/buffWindows.json'
import type { CondRow } from './calc'
import { fmtInt } from './i18n'
import { imgUrl } from './icons'
import type { GcsimAction } from '../core/gcsim/config'
import { formsOf } from '../core/gcsim/forms'
import { baseOf, countOf, dashAfter, dashCancel, hitsOf, isStay, variableOf } from '../core/gcsim/estimate'
import { actLabel } from './RotationEditor'

type BuffInfo = { type?: string; durationS?: number; cooldownS?: number; note?: string; source?: string }
const WINDOWS = (buffWindows as { buffs: Record<string, BuffInfo> }).buffs

const GROUPS: { type: string; en: string; ru: string }[] = [
  { type: 'timed', en: 'Timed buffs', ru: 'Баффы с таймером' },
  { type: 'state', en: 'States and forms', ru: 'Состояния и формы' },
  { type: 'onfield', en: 'On-field / in the area', ru: 'На поле / в зоне' },
  { type: 'enemy', en: 'Debuffs on the enemy', ru: 'Дебаффы на враге' },
  { type: 'stacks', en: 'Stacks', ru: 'Стаки' },
  { type: 'charges', en: 'Charges', ru: 'Заряды' },
  { type: 'condition', en: 'Conditions', ru: 'Условия' },
]

// The four sections of the timeline, in reading order: who did what, what was on the enemy, what reacted, what buffed
const SECTION = {
  chars: { en: 'Characters: actions and hits', ru: 'Персонажи: действия и удары' },
  auras: { en: 'Auras on the enemy', ru: 'Ауры на враге' },
  reactions: { en: 'Reactions', ru: 'Реакции' },
  buffs: { en: 'Buffs and snapshots', ru: 'Баффы и снапшоты' },
} as const
/** aura and reaction names (the glossary's terms) */
const AURA_NAME: Record<string, { en: string; ru: string }> = {
  pyro: { en: 'Pyro', ru: 'Пиро' }, hydro: { en: 'Hydro', ru: 'Гидро' }, electro: { en: 'Electro', ru: 'Электро' }, cryo: { en: 'Cryo', ru: 'Крио' },
  dendro: { en: 'Dendro', ru: 'Дендро' }, anemo: { en: 'Anemo', ru: 'Анемо' }, geo: { en: 'Geo', ru: 'Гео' },
  quicken: { en: 'Quicken', ru: 'Стимуляция' }, frozen: { en: 'Frozen', ru: 'Заморозка' }, burning: { en: 'Burning', ru: 'Горение' },
  'dendro-fuel': { en: 'Dendro (burning)', ru: 'Дендро (горит)' },
}
const AURA_COLOR: Record<string, string> = { quicken: 'dendro', frozen: 'cryo', burning: 'pyro', 'dendro-fuel': 'dendro' }
const AURA_ORDER = ['pyro', 'hydro', 'electro', 'cryo', 'frozen', 'dendro', 'quicken', 'dendro-fuel', 'burning']
const REACTION_NAME: Record<string, { en: string; ru: string }> = {
  vaporize: { en: 'Vaporize', ru: 'Пар' }, melt: { en: 'Melt', ru: 'Таяние' }, aggravate: { en: 'Aggravate', ru: 'Обострение' }, spread: { en: 'Spread', ru: 'Разрастание' },
  overloaded: { en: 'Overloaded', ru: 'Перегрузка' }, electrocharged: { en: 'Electro-Charged', ru: 'Заряжен' }, superconduct: { en: 'Superconduct', ru: 'Сверхпроводник' },
  swirl: { en: 'Swirl', ru: 'Рассеивание' }, shattered: { en: 'Shattered', ru: 'Разбит' }, bloom: { en: 'Bloom', ru: 'Бутонизация' }, hyperbloom: { en: 'Hyperbloom', ru: 'Вегетация' },
  burgeon: { en: 'Burgeon', ru: 'Цветение' }, burning: { en: 'Burning', ru: 'Горение' }, crystallize: { en: 'Crystallize', ru: 'Кристалл' }, freeze: { en: 'Frozen', ru: 'Заморозка' },
  quicken: { en: 'Quicken', ru: 'Стимуляция' }, lunarcharged: { en: 'Lunar-Charged', ru: 'Лунный заряд' }, lunarbloom: { en: 'Lunar-Bloom', ru: 'Лунная бутонизация' },
  lunarcrystallize: { en: 'Lunar-Crystallize', ru: 'Лунный кристалл' }, stellarswirl: { en: 'Stellar Swirl', ru: 'Звёздное рассеивание' }, stellardetonation: { en: 'Stellar Swirl Detonation', ru: 'Детонация звёздного рассеивания' },
}
const REACTION_ORDER = Object.keys(REACTION_NAME)
/** U lost per second by an aura laid by an application of gauge g: 0.8·g lasts 2.5·g + 7 s (gcsim reactable.go, KQM's gauge theory) */
const decayOf = (g: number) => (0.8 * g) / (2.5 * g + 7)

interface Span { a: number; b: number; v: number | boolean }
interface Track { key: string; label: string; owner: number; type: string; spans: Span[]; info?: BuffInfo }

const ROW = 22
const fmtU = (v: number) => (Math.round(v * 100) / 100).toLocaleString('en', { maximumFractionDigits: 2 })
/** rough width of a 12px label character, to size the left column and cut what still does not fit */
const CHAR = 6.5

const auraText = (a: Record<string, number>, lang: Lang) => Object.entries(a).filter(([, v]) => v > 0).map(([k, v]) => `${AURA_NAME[k]?.[lang] ?? k} ${fmtU(v)}U`).join(', ') || '—'

export function RotationTimeline({ team, rotation, sim, conds, lang, eleColor, windows, moved, onMove, labelFor, actions, acts, onActs }: {
  team: TeamCtx
  rotation: Rotation
  sim: RotationResult
  conds: CondRow[]
  lang: Lang
  eleColor: Record<string, string>
  /** real buff windows (gcsim status timers) per condition key, when the preset has them */
  windows?: Record<string, { a: number; b: number }[]>
  /** windows the player moved (seconds), and the callback that stores them (null = back to gcsim's) */
  moved?: Record<string, { a: number; b: number }[]>
  onMove?: (key: string, ws: { a: number; b: number }[] | null) => void
  /** names for condition keys the rows do not cover (gcsim statuses) */
  labelFor?: (key: string) => string
  /** gcsim's executed actions of the pass (frames from its start) and the editor's list: a lane of actions under each
   * character's hits, where a dash cuts a Normal Attack (Max, 5 Dec 2026: dash cancels placed on the timeline, the
   * timing left to the player, with the earliest cancel frame from gcsim's tables shown as the recommended point) */
  actions?: { f: number; c: number; a: string }[]
  acts?: GcsimAction[]
  onActs?: (next: GcsimAction[]) => void
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  // the drawing is as wide as its panel (1 unit = 1 px), so text keeps its size on wide screens
  const wrapRef = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(1200)
  useEffect(() => {
    if (!wrapRef.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(900, Math.round(e.contentRect.width))))
    ro.observe(wrapRef.current)
    return () => ro.disconnect()
  }, [])
  const RIGHT = W - 24
  const [drag, setDrag] = useState<{ key: string; i: number; x0: number; dt: number } | null>(null)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number; text: string[] } | null>(null)
  // the tooltip goes below and right of the pointer; where it would leave the screen it turns to the left or above, and
  // it always stays inside the window (Max, 2026-12-06: a hit at the right edge pushed it off the screen)
  const tipRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = tipRef.current
    if (!el || !hover) return
    const GAP = 12, EDGE = 8
    const { width: w, height: h } = el.getBoundingClientRect()
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight
    let x = hover.x + GAP, y = hover.y + GAP
    if (x + w > vw - EDGE) x = hover.x - GAP - w
    if (y + h > vh - EDGE) y = hover.y - GAP - h
    el.style.left = `${Math.max(EDGE, Math.min(x, vw - EDGE - w))}px`
    el.style.top = `${Math.max(EDGE, Math.min(y, vh - EDGE - h))}px`
  }, [hover])
  const end = Math.max(rotation.duration, ...sim.events.map((e) => e.t)) || 1

  // the action lane: each executed action, the Normal Attack hits with their dash cancel point and whole animation,
  // each tied to its place in the list (`attack:4` = four of them) so a dash can be put after any hit
  const lane = useMemo(() => {
    if (!actions || !acts) return null
    const keys = team.members.map((m) => m.key), cons = team.members.map((m) => m.constellation)
    const forms = formsOf(acts, keys, cons)
    // (the list's own stays on the field, Mizuki in Dreamdrifter, are gcsim's waits: kept then)
    const stays = acts.some((x) => isStay(x.a))
    // (a stay to the state's end may be several waits in a row: one)
    const ex = actions.filter((x, j) => !/^(swap|delay|noop)/.test(x.a) && (stays || !/^wait/.test(x.a)) && !(/^wait/.test(x.a) && /^wait/.test(actions[j - 1]?.a ?? '')))
    const at: { i: number; k: number }[] = []
    acts.forEach((x, i) => { for (let k = 0; k < countOf(x.a); k++) at.push({ i, k }) })
    // (edits only when the pass is the list as written: gcsim ran every action once)
    const ok = !!onActs && at.length === ex.length && ex.every((x, j) => acts[at[j].i]?.member === x.c && baseOf(acts[at[j].i].a) === baseOf(x.a))
    const counter: number[] = []
    let prev = -1
    const items = ex.map((x, j) => {
      if (prev >= 0 && prev !== x.c) counter[prev] = 0
      prev = x.c
      const pos = ok ? at[j] : undefined
      const b = baseOf(x.a)
      let cut: { at: number; full: number } | undefined
      if (b === 'attack') {
        const h = counter[x.c] ?? 0
        const d = dashCancel(keys[x.c], pos ? acts[pos.i].a : 'attack', h, pos ? forms[pos.i] : undefined)
        cut = { at: x.f / 60 + d.at / 60, full: x.f / 60 + d.full / 60 }
        counter[x.c] = (h + 1) % hitsOf(keys[x.c])
      } else counter[x.c] = 0
      const variable = variableOf(keys[x.c], pos ? acts[pos.i].a : x.a, pos ? forms[pos.i] : undefined)
      return { c: x.c, a: x.a, t: x.f / 60, end: (ex[j + 1]?.f ?? x.f + 30) / 60, pos, cut, variable, label: pos ? (forms[pos.i]?.short?.[lang] ?? actLabel(acts[pos.i].a, lang, keys[x.c])) : actLabel(x.a, lang, keys[x.c]) }
    })
    return { items, ok }
  }, [actions, acts, onActs, team.members, lang])
  const [dashDrag, setDashDrag] = useState<{ j: number; x0: number; dx: number } | null>(null)

  const tracks = useMemo(() => {
    const rowOf = new Map(conds.map((r) => [r.key, r]))
    const evs = [...rotation.events].sort((a, b) => a.t - b.t)
    const keys = new Set<string>()
    for (const e of evs) for (const k of Object.keys(e.conds ?? {})) keys.add(k)
    const out: Track[] = []
    for (const k of keys) {
      // a condition no buff of this team reads (a rotation's helper flag, Geo Resonance with one Geo character) has no
      // name to show: it stays off the timeline rather than as a raw key
      const row = rowOf.get(k)
      const label = row ? (row.track ?? row.label) : labelFor?.(k)
      if (!label || label === k || label === k.replace(/^gcsim:/, '')) continue
      const spans: Span[] = []
      let cur: Span | null = null
      evs.forEach((e, i) => {
        const v = e.conds?.[k]
        const on = typeof v === 'number' ? v > 0 : !!v
        const t = e.t, next = evs.at(i + 1)?.t ?? t
        if (on && cur && cur.v === v) { cur.b = next; return }
        if (cur) { spans.push(cur); cur = null }
        if (on) cur = { a: t, b: Math.max(next, t + 0.05), v: v as number | boolean }
      })
      if (cur) spans.push(cur)
      if (!spans.length) continue
      const info = WINDOWS[k]
      let shown: Span[] = spans
      const real = moved?.[k] ?? windows?.[k]
      if (real?.length) {
        // the buff's own timer as gcsim ran it: start to expiry, whatever hits fall inside
        shown = real.map((w) => ({ a: w.a, b: w.b, v: true }))
      } else if (spans.every((x) => typeof x.v === 'boolean')) {
        // no timer from gcsim: a window starts where the buff first covers a hit and lasts its duration (game text);
        // windows that overlap or touch are one window
        const dur = info?.durationS
        const grown = spans.map((x) => ({ ...x, b: dur ? Math.max(x.b, x.a + dur) : x.b }))
        shown = []
        for (const w of grown) { const last = shown.at(-1); if (last && w.a <= last.b + (dur ? 0 : 0.5)) last.b = Math.max(last.b, w.b); else shown.push({ ...w }) }
      }
      out.push({ key: k, label, owner: row?.owner ?? -1, type: info?.type ?? 'condition', spans: shown, info })
    }
    return out
  }, [rotation, conds, windows, moved, labelFor])

  // auras on the enemy over time: per aura, the gauge between the logged applications (straight lines: an aura decays
  // at a constant rate) and its fade after the last one
  const auraRows = useMemo(() => {
    const samples = [...(rotation.auras ?? [])].sort((a, b) => a.t - b.t)
    const keys = new Set<string>()
    for (const x of samples) for (const k of [...Object.keys(x.before), ...Object.keys(x.after)]) keys.add(k)
    return [...keys].sort((a, b) => (AURA_ORDER.indexOf(a) + 99) % 99 - (AURA_ORDER.indexOf(b) + 99) % 99).map((k) => {
      const pts: [number, number][] = []
      let prev: { t: number; v: number } | null = null
      let rate = 0.1
      for (const x of samples) {
        const b = x.before[k] ?? 0, a = x.after[k] ?? 0
        if (prev && prev.v > 0) {
          if (b > 0 && b < prev.v && x.t > prev.t) rate = (prev.v - b) / (x.t - prev.t)
          // gone before this application: it ran out on the way
          if (b === 0) { const tz = Math.min(x.t, prev.t + prev.v / rate); pts.push([tz, 0]) }
        }
        if (!prev && b === 0 && a === 0) continue
        if (a > 0 && b === 0 && x.element === k) rate = decayOf(x.gauge || 1)
        pts.push([x.t, b], [x.t, a])
        prev = { t: x.t, v: a }
      }
      if (prev && prev.v > 0) pts.push([prev.t + prev.v / rate, 0])
      const apps = samples.filter((x) => x.element === k || (k === 'frozen' && (x.after.frozen ?? 0) > (x.before.frozen ?? 0)))
      return { key: k, pts, max: Math.max(0, ...pts.map((p) => p[1])), apps }
    }).filter((r) => r.max > 0)
  }, [rotation.auras])
  const reactionRows = useMemo(() => {
    const by = new Map<string, ReturnType<typeof reactionMarks>>()
    for (const m of reactionMarks(rotation)) by.set(m.kind, [...(by.get(m.kind) ?? []), m])
    return [...by].sort((a, b) => (REACTION_ORDER.indexOf(a[0]) + 99) % 99 - (REACTION_ORDER.indexOf(b[0]) + 99) % 99).map(([kind, marks]) => ({ kind, marks }))
  }, [rotation])
  // abilities whose hits use the buffs of an earlier moment (their snapshot): from that moment to their last hit
  const snapRows = useMemo(() => {
    const by = new Map<string, { member: number; hit: string; a: number; b: number }>()
    for (const e of rotation.events) {
      if (!('hit' in e) || e.snap === undefined) continue
      const k = `${e.member}|${e.hit}|${e.snap.toFixed(2)}`
      const r = by.get(k) ?? { member: e.member, hit: e.hit, a: e.snap, b: e.t }
      r.b = Math.max(r.b, e.t); by.set(k, r)
    }
    const rows = new Map<string, { member: number; hit: string; spans: { a: number; b: number }[] }>()
    for (const r of by.values()) { const k = `${r.member}|${r.hit}`; const row = rows.get(k) ?? { member: r.member, hit: r.hit, spans: [] }; row.spans.push({ a: r.a, b: r.b }); rows.set(k, row) }
    return [...rows.values()]
  }, [rotation])

  // the left column is as wide as its longest label needs, up to 40% of the panel
  const names = team.members.map((m) => getCharacter(m.key).name[lang])
  // (a buff's row starts after its owner's portrait, as the hit rows do)
  const longest = Math.max(...tracks.map((t) => t.label.length + 4), ...names.map((n) => n.length + 20), 20)
  const LEFT = Math.round(Math.min(W * 0.4, 24 + longest * CHAR))
  const fit = Math.floor((LEFT - 24) / CHAR)
  const fitTrack = fit - 4
  const X = (t: number) => LEFT + (Math.min(Math.max(t, 0), end) / end) * (RIGHT - LEFT)
  const groups = GROUPS.map((g) => ({ ...g, tracks: tracks.filter((t) => t.type === g.type) })).filter((g) => g.tracks.length)
  const members = team.members.map((m) => getCharacter(m.key))
  const maxHit = Math.max(1, ...sim.events.map((e) => e.dmg))

  // rows: four sections, each under its own band: characters (hits, then gcsim's meters), auras, reactions, buffs
  let y = 30
  const bands: { key: keyof typeof SECTION; y: number; note?: string }[] = []
  const band = (key: keyof typeof SECTION, note?: string) => { y += bands.length ? 16 : 4; bands.push({ key, y: y + 12, note }); y += 16 }
  band('chars')
  const hitRows = members.map((c, i) => ({ c, i, y: (y += ROW + (lane ? 24 : 0)) }))
  y += 8
  // gcsim's HP, Bond of Life, Fanfare and healing per character (from the run's log)
  const KIND_LABEL = { hp: { en: 'HP %', ru: 'HP, %' }, bond: { en: 'Bond of Life, % HP', ru: 'Долг жизни, % HP' }, fanfare: { en: 'Fanfare', ru: 'Фанфары' }, heal: { en: 'Healing received', ru: 'Получено лечения' } } as const
  const meters = (rotation.meters ?? []).filter((m) => m.member < members.length)
    .sort((a, b) => a.member - b.member || ['hp', 'bond', 'fanfare', 'heal'].indexOf(a.kind) - ['hp', 'bond', 'fanfare', 'heal'].indexOf(b.kind))
  const meterHead = meters.length ? (y += ROW) : 0
  const meterRows = meters.map((m) => ({ m, y: (y += ROW + 6) }))
  const AROW = 30
  const auraMax = Math.max(1, ...auraRows.map((r) => r.max))
  if (auraRows.length) band('auras', lang === 'ru' ? `шкала до ${fmtU(auraMax)}U · штрихи сверху: нанесения элемента` : `scale to ${fmtU(auraMax)}U · ticks on top: applications of the element`)
  const auraLayout = auraRows.map((r) => ({ r, y: (y += AROW) }))
  if (reactionRows.length) band('reactions')
  const reactionLayout = reactionRows.map((r) => ({ r, y: (y += ROW) }))
  if (groups.length || snapRows.length) band('buffs')
  const groupRows = groups.map((g) => {
    const head = (y += ROW)
    const rows = g.tracks.map((t) => ({ t, y: (y += ROW) }))
    return { g, head, rows }
  })
  const snapHead = snapRows.length ? (y += ROW) : 0
  const snapLayout = snapRows.map((r) => ({ r, y: (y += ROW) }))
  const H = y + 24
  const ticks = Array.from({ length: Math.floor(end) + 1 }, (_, i) => i).filter((s) => end <= 25 || s % 5 === 0)
  const fmtV = (v: number | boolean) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : '')
  // dragging a window (stage 4): only gcsim-timed boolean buffs; same length, inside the rotation, cooldown kept
  const draggable = (k: string) => !!windows?.[k]?.length && !!onMove
  const toSec = (px: number) => { const r = svgRef.current!.getBoundingClientRect(); return (px / r.width) * W / (RIGHT - LEFT) * end }
  const timeAt = (clientX: number) => { const r = svgRef.current!.getBoundingClientRect(); return (((clientX - r.left) / r.width) * W - LEFT) / (RIGHT - LEFT) * end }
  const sec2 = (s: number) => s.toFixed(1).replace('.', lang === 'ru' ? ',' : '.')
  // a dash dropped on a Normal Attack hit of its character: moved there in the list (the string split after that hit)
  const dropDash = (j: number, clientX: number) => {
    if (!lane?.ok || !acts || !onActs) return
    const d = lane.items[j], t = timeAt(clientX)
    const hit = lane.items.filter((x) => x.c === d.c && x.cut && x.t <= t && t <= Math.max(x.end, x.cut.full)).at(-1)
    if (!hit?.pos || !d.pos) return
    const without = acts.filter((_, i) => i !== d.pos!.i)
    const i = hit.pos.i - (d.pos.i < hit.pos.i ? 1 : 0)
    if (hit.pos.i === d.pos.i - 1 && hit.pos.k === countOf(acts[hit.pos.i].a) - 1) return
    onActs(dashAfter(without, i, hit.pos.k))
  }
  const finish = () => {
    if (!drag || !onMove) return setDrag(null)
    const tr = tracks.find((x) => x.key === drag.key)!
    const ws = tr.spans.map((w) => ({ a: w.a, b: w.b }))
    const w = ws[drag.i], len = w.b - w.a
    const a = Math.min(Math.max(0, w.a + drag.dt), Math.max(0, end - len))
    const cd = tr.info?.cooldownS
    const clash = cd ? ws.some((o, j) => j !== drag.i && Math.abs(o.a - a) < cd - 1e-6) : false
    if (clash) setBlocked(lang === 'ru' ? `Нельзя: откат ${cd} с между окнами` : `Not allowed: ${cd}s cooldown between windows`)
    else { setBlocked(null); ws[drag.i] = { a, b: a + len }; onMove(drag.key, ws.sort((p, q) => p.a - q.a)) }
    setDrag(null)
  }

  // which buffs actually counted for a hit: the hit's own conditions (per-hit coverage), not the drawn windows
  const trackOf = new Map(tracks.map((t) => [t.key, t]))
  // the buffs on a hit, by their timeline names and whose they are (two holders of one set read alike otherwise); the
  // conditions the timeline leaves out stay out of the tooltip too
  const coveredAt = (t: number, member: number) => {
    const ev = rotation.events.find((e) => Math.abs(e.t - t) < 1e-6 && ('member' in e ? e.member === member : true))
    return Object.entries(ev?.conds ?? {}).filter(([k, v]) => trackOf.has(k) && (typeof v === 'number' ? v > 0 : !!v)).map(([k, v]) => {
      const tr = trackOf.get(k)!
      return (tr.owner >= 0 ? `${members[tr.owner].name[lang]} · ` : '') + tr.label + (typeof v === 'number' && v !== 1 ? ` (${fmtV(v)})` : '')
    })
  }

  // the reaction a hit triggered (amplifying or catalyze), for its tooltip
  const reactionAt = (t: number, member: number) => {
    const ev = rotation.events.find((e) => Math.abs(e.t - t) < 1e-6 && 'hit' in e && e.member === member && e.reaction)
    const k = ev && 'hit' in ev ? ev.reaction : undefined
    return k ? [`${lang === 'ru' ? 'реакция' : 'reaction'}: ${REACTION_NAME[k]?.[lang] ?? k}`] : []
  }

  return (
    <section className="rot-timeline">
      <h2>{lang === 'ru' ? 'Таймлайн ротации' : 'Rotation timeline'}</h2>
      <details className="tl-help">
        <summary>{lang === 'ru' ? 'Как читать таймлайн' : 'How to read the timeline'}</summary>
        <p className="tl-hint">{lang === 'ru'
        ? 'Четыре блока сверху вниз: кто что сделал, что висело на враге, какие реакции сработали, какие баффы действовали. Аура нарисована в единицах U: высота полосы — сколько элемента осталось на враге, штрихи над ней — нанесения (удар под ICD штриха не даёт). Ромб в блоке реакций — одна реакция; наведите, чтобы увидеть, кто её вызвал и каким ударом. Удары и окна баффов по кадрам ротации (в пресетах gcsim окна — его таймеры статусов; их можно перетаскивать, урон пересчитается, ↺ вернёт как было). Бафф действует на удар, только если окно накрывает удар и удар подходит баффу. Наведите на удар: его урон и баффы, которые на него сработали.'
        : "Four blocks from top to bottom: who did what, what was on the enemy, which reactions happened, which buffs were up. An aura is drawn in gauge units (U): the height is how much of the element is left on the enemy, the ticks above it are applications (a hit under ICD leaves no tick). A diamond in the reactions block is one reaction; hover it for who triggered it and with which hit. Hits and buff windows by the rotation's frames (in gcsim presets the windows are its status timers; drag them and the damage updates, ↺ resets). A buff counts for a hit only when its window covers the hit and the hit qualifies. Hover a hit for its damage and the buffs that applied to it."}</p>
      </details>
      <div className="tl-wrap" ref={wrapRef} onMouseLeave={() => setHover(null)}>
        {blocked && <div className="tl-blocked">{blocked}</div>}
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={lang === 'ru' ? 'Таймлайн ротации' : 'Rotation timeline'}>
          <defs>
            <pattern id="tl-cut-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="rgba(76, 138, 30, .08)" /><line x1="0" y1="0" x2="0" y2="6" stroke="rgba(76, 138, 30, .55)" strokeWidth="2" />
            </pattern>
          </defs>
          <g className="tl-axis">
            {ticks.map((s) => (
              <g key={s}>
                <line x1={X(s)} x2={X(s)} y1={30} y2={H - 16} />
                <text x={X(s)} y={22} textAnchor="middle">{s}{lang === 'ru' ? ' с' : 's'}</text>
              </g>
            ))}
          </g>
          {bands.map((b) => (
            <g key={b.key}>
              <rect className="tl-band" x={0} y={b.y - 12} width={W} height={17} />
              <text className="tl-section" x={10} y={b.y}>{SECTION[b.key][lang]}</text>
              {b.note && <text className="tl-section-note" x={RIGHT} y={b.y} textAnchor="end">{b.note}</text>}
            </g>
          ))}
          {hitRows.map(({ c, i, y: ry }) => (
            <g key={i}>
              <image href={imgUrl('s', team.members[i].key)} x={8} y={ry - 13} width={22} height={22} />
              <text className="tl-label tl-who" x={36} y={ry + 4} fill={eleColor[c.element]}>{c.name[lang]}</text>
              {lane && (
                <g className={`tl-lane${lane.ok ? ' edit' : ''}`}>
                  <rect className="tl-lane-bg" x={LEFT} y={ry + 10} width={RIGHT - LEFT} height={26} />
                  {lane.items.map((it, j) => {
                    if (it.c !== i) return null
                    const next = lane.items[j + 1]
                    const dashed = next && next.c === i && baseOf(next.a) === 'dash'
                    const isDash = baseOf(it.a) === 'dash'
                    const x0 = X(it.t) + (dashDrag?.j === j ? dashDrag.dx : 0)
                    const tip = [`${it.t.toFixed(2)}${lang === 'ru' ? ' с' : 's'} · ${c.name[lang]}: ${it.label}`, ...(it.variable ? [`≈ ${it.variable.why[lang]} (${lang === 'ru' ? 'длина по прогону' : 'length as run'}: ${sec2(it.end - it.t)} ${lang === 'ru' ? 'с' : 's'})`] : [])]
                    if (isDash) return (
                      <g key={j} className={`tl-dash${lane.ok ? ' drag' : ''}`}
                        onPointerDown={lane.ok ? (ev) => { (ev.target as Element).setPointerCapture(ev.pointerId); setDashDrag({ j, x0: ev.clientX, dx: 0 }) } : undefined}
                        onPointerMove={(ev) => { if (dashDrag?.j === j) setDashDrag({ ...dashDrag, dx: toSec(ev.clientX - dashDrag.x0) / end * (RIGHT - LEFT) }) }}
                        onPointerUp={(ev) => { if (dashDrag?.j === j) { const moved = Math.abs(ev.clientX - dashDrag.x0) > 3; setDashDrag(null); if (moved) dropDash(j, ev.clientX) } }}
                        onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [...tip, lane.ok ? (lang === 'ru' ? 'тянется на другую атаку этого персонажа' : 'drag it onto another Normal Attack of this character') : ''].filter(Boolean) })}>
                        <rect className="tl-dash-hit" x={x0 - 8} y={ry + 8} width={Math.max(16, X(it.end) - X(it.t)) + 16} height={30} />
                        <line x1={x0} x2={x0} y1={ry + 10} y2={ry + 24} />
                        <rect x={x0 - 1} y={ry + 23} width={Math.max(18, X(it.end) - X(it.t))} height={12} rx={6} />
                        <text x={x0 + 4} y={ry + 32}>⇔</text>
                      </g>
                    )
                    return (
                      <g key={j}>
                        <rect className={`tl-act${it.variable ? ' var' : ''}`} x={X(it.t)} y={ry + 13} width={Math.max(2, X(it.end) - X(it.t) - 1)} height={8} rx={2} fill={eleColor[c.element]} stroke={it.variable ? eleColor[c.element] : undefined}
                          onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: tip })} />
                        {it.variable && <text className="tl-var" x={X(it.t) + 2} y={ry + 11}>≈</text>}
                        {it.cut && dashed && ((cut) => (
                          <g>
                            <rect className="tl-cut" x={X(next.t)} y={ry + 13} width={Math.max(0, X(cut.full) - X(next.t))} height={8} />
                            <line className="tl-rec" x1={X(cut.at)} x2={X(cut.at)} y1={ry + 8} y2={ry + 26}
                              onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [lang === 'ru' ? `рекомендуемая отмена: ${sec2(cut.at - it.t)} с от начала удара (раньше рывок срывает удар)` : `recommended cancel: ${sec2(cut.at - it.t)}s into the hit (earlier, the dash cancels the hit itself)`, lang === 'ru' ? `срезано: ${sec2(cut.full - next.t)} с анимации` : `cut: ${sec2(cut.full - next.t)}s of animation`] })} />
                          </g>
                        ))(it.cut)}
                        {it.cut && !dashed && lane.ok && (
                          <g className="tl-adddash" onClick={() => onActs!(dashAfter(acts!, it.pos!.i, it.pos!.k))}
                            onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [lang === 'ru' ? `+ рывок здесь: отмена на ${sec2(it.cut!.at - it.t)} с от начала удара, срезает ${sec2(it.cut!.full - it.cut!.at)} с` : `+ dash here: a cancel ${sec2(it.cut!.at - it.t)}s into the hit, cutting ${sec2(it.cut!.full - it.cut!.at)}s`] })}>
                            <line x1={X(it.cut.at)} x2={X(it.cut.at)} y1={ry + 9} y2={ry + 25} />
                            <circle cx={X(it.cut.at)} cy={ry + 17} r={5} />
                          </g>
                        )}
                      </g>
                    )
                  })}
                </g>
              )}
              {sim.events.filter((e) => e.member === i).map((e, j) => {
                const h = 4 + 14 * Math.sqrt(e.dmg / maxHit)
                return (
                  <rect key={j} className="tl-hit" x={X(e.t) - 1.5} y={ry - h / 2} width={3} height={h} fill={eleColor[c.element]}
                    onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [`${e.t.toFixed(2)}${lang === 'ru' ? ' с' : 's'} · ${c.name[lang]}: ${e.label}`, `${fmtInt(e.dmg, lang)}`, ...reactionAt(e.t, i), ...coveredAt(e.t, i).map((l) => '+ ' + l)] })} />
                )
              })}
            </g>
          ))}
          {meters.length > 0 && <text className="tl-group" x={12} y={meterHead + 4}>{lang === 'ru' ? 'HP, лечение и долг жизни (лог gcsim)' : 'HP, healing and Bond of Life (gcsim log)'}</text>}
          {meterRows.map(({ m, y: ry }, j) => {
            const c = members[m.member]
            const top = Math.max(m.kind === 'hp' ? 100 : m.kind === 'fanfare' ? 300 : 1e-9, ...m.pts.map((p) => p.v))
            const yv = (v: number) => ry + 9 - (Math.min(v, top) / top) * 20
            const label = `${c.name[lang]}: ${KIND_LABEL[m.kind][lang]}`
            return (
              <g key={j}>
                <text className="tl-label" x={12} y={ry + 4}>{label.length > fit ? label.slice(0, fit - 1) + '…' : label}</text>
                <line className="tl-meter-base" x1={LEFT} x2={RIGHT} y1={ry + 9} y2={ry + 9} />
                {m.kind === 'heal'
                  ? m.pts.map((p, k) => <rect key={k} className="tl-heal" x={X(p.t) - 1} y={yv(p.v)} width={2} height={ry + 9 - yv(p.v)}
                      onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [`${p.t.toFixed(2)}${lang === 'ru' ? ' с' : 's'} · ${c.name[lang]}`, `+${fmtInt(p.v, lang)} HP`] })} />)
                  : <polyline className={`tl-meter tl-${m.kind}`} fill="none" stroke={eleColor[c.element]}
                      points={[{ t: 0, v: m.pts[0].v }, ...m.pts, { t: end, v: m.pts.at(-1)!.v }].flatMap((p, k, a) => (k ? [`${X(p.t)},${yv(a[k - 1].v)}`, `${X(p.t)},${yv(p.v)}`] : [`${X(p.t)},${yv(p.v)}`])).join(' ')}
                      onMouseMove={(ev) => { const r = svgRef.current!.getBoundingClientRect(); const t = ((ev.clientX - r.left) / r.width * W - LEFT) / (RIGHT - LEFT) * end; const p = [...m.pts].reverse().find((x) => x.t <= t) ?? m.pts[0]; setHover({ x: ev.clientX, y: ev.clientY, text: [`${t.toFixed(1)}${lang === 'ru' ? ' с' : 's'} · ${label}`, (Math.round(p.v * 10) / 10).toLocaleString(lang)] }) }} />}
                <text className="tl-v" x={RIGHT + 4} y={ry + 4}>{m.kind === 'heal' ? fmtInt(m.pts.reduce((a, p) => a + p.v, 0), lang) : Math.round(m.pts.at(-1)!.v)}</text>
              </g>
            )
          })}
          {auraLayout.map(({ r, y: ry }) => {
            const color = eleColor[AURA_COLOR[r.key] ?? r.key] ?? '#888'
            const base = ry + 9, yv = (v: number) => base - (Math.min(v, auraMax) / auraMax) * (AROW - 8)
            // the part of the line inside the rotation (a pass of a loop starts with what the previous one left)
            const inside: [number, number][] = []
            r.pts.forEach((p, i) => {
              const q = r.pts[i - 1]
              if (q && q[0] < 0 && p[0] > 0) inside.push([0, q[1] + (p[1] - q[1]) * (0 - q[0]) / (p[0] - q[0])])
              if (p[0] >= 0 && p[0] <= end) inside.push(p)
              else if (q && q[0] <= end && p[0] > end) inside.push([end, q[1] + (p[1] - q[1]) * (end - q[0]) / (p[0] - q[0])])
            })
            const name = AURA_NAME[r.key]?.[lang] ?? r.key
            const at = (t: number) => { let v = 0; for (let i = 1; i < inside.length; i++) { const [t0, v0] = inside[i - 1], [t1, v1] = inside[i]; if (t >= t0 && t <= t1) v = t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0) } return v }
            return (
              <g key={r.key}>
                <text className="tl-label" x={12} y={ry + 4} fill={color}>{name}<tspan className="tl-v" dx={6}>{lang === 'ru' ? 'до' : 'up to'} {fmtU(r.max)}U</tspan></text>
                <line className="tl-meter-base" x1={LEFT} x2={RIGHT} y1={base} y2={base} />
                {inside.length > 1 && <polygon className="tl-aura" fill={color} stroke="none"
                  points={[`${X(inside[0][0])},${base}`, ...inside.map(([t, v]) => `${X(t)},${yv(v)}`), `${X(inside.at(-1)![0])},${base}`].join(' ')}
                  onMouseMove={(ev) => { const b = svgRef.current!.getBoundingClientRect(); const t = ((ev.clientX - b.left) / b.width * W - LEFT) / (RIGHT - LEFT) * end; setHover({ x: ev.clientX, y: ev.clientY, text: [`${t.toFixed(1)}${lang === 'ru' ? ' с' : 's'} · ${name}`, `${fmtU(at(t))}U`] }) }} />}
                {inside.length > 1 && <polyline className="tl-aura-line" fill="none" stroke={color} points={inside.map(([t, v]) => `${X(t)},${yv(v)}`).join(' ')} />}
                {r.apps.filter((x) => x.t >= 0 && x.t <= end).map((x, j) => (
                  <rect key={j} className="tl-app" x={X(x.t) - 1} y={ry - AROW + 12} width={2} height={5} fill={color}
                    onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [
                      `${x.t.toFixed(2)}${lang === 'ru' ? ' с' : 's'} · ${members[x.member]?.name[lang] ?? ''}: ${x.abil}`,
                      `${AURA_NAME[x.element]?.[lang] ?? x.element} ${fmtU(x.gauge)}U`,
                      `${lang === 'ru' ? 'до' : 'before'}: ${auraText(x.before, lang)}`, `${lang === 'ru' ? 'после' : 'after'}: ${auraText(x.after, lang)}`] })} />
                ))}
              </g>
            )
          })}
          {reactionLayout.map(({ r, y: ry }) => {
            const name = REACTION_NAME[r.kind]?.[lang] ?? r.kind
            const shown = r.marks.filter((m) => m.t >= 0 && m.t <= end)
            return (
              <g key={r.kind}>
                <text className="tl-label" x={12} y={ry + 4}>{name} ×{shown.length}</text>
                <line className="tl-meter-base" x1={LEFT} x2={RIGHT} y1={ry} y2={ry} />
                {shown.map((m, j) => {
                  const c = members[m.member]
                  const hit = sim.events.find((e) => e.member === m.member && Math.abs(e.t - m.t) < 1e-6)
                  return (
                    <path key={j} className="tl-react" d={`M${X(m.t)},${ry - 6} l5,6 l-5,6 l-5,-6 z`} fill={eleColor[m.ele ?? ''] ?? eleColor[c?.element ?? ''] ?? '#888'}
                      onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [
                        `${m.t.toFixed(2)}${lang === 'ru' ? ' с' : 's'} · ${name}${m.ele ? ` (${AURA_NAME[m.ele]?.[lang] ?? m.ele})` : ''}`,
                        hit ? fmtInt(hit.dmg, lang) : '',
                        `${c?.name[lang] ?? ''}${hit && hit.label !== r.kind ? `: ${hit.label}` : ''}`].filter((l, i) => i !== 1 || l) })} />
                  )
                })}
              </g>
            )
          })}
          {groupRows.map(({ g, head, rows }) => (
            <g key={g.type}>
              <text className="tl-group" x={12} y={head + 4}>{g[lang]}</text>
              {rows.map(({ t, y: ry }) => (
                <g key={t.key}>
                  <title>{t.owner >= 0 ? `${members[t.owner].name[lang]}: ` : ''}{t.label}{t.info?.durationS ? ` · ${t.info.durationS}${lang === 'ru' ? ' с' : 's'}` : ''}</title>
                  {t.owner >= 0 && <image href={imgUrl('s', team.members[t.owner].key)} x={10} y={ry - 10} width={19} height={19} />}
                  <text className="tl-label" x={36} y={ry + 4}>{t.label.length > fitTrack ? t.label.slice(0, fitTrack - 1) + '…' : t.label}</text>
                  {t.spans.map((s, j) => {
                    const dt = drag && drag.key === t.key && drag.i === j ? drag.dt : 0
                    return (
                    <g key={j}>
                      <rect className={`tl-span tl-${g.type}${draggable(t.key) ? ' tl-drag' : ''}`} x={X(s.a + dt)} y={ry - 7} width={Math.max(2, X(s.b + dt) - X(s.a + dt))} height={14} rx={3}
                        onPointerDown={draggable(t.key) ? (ev) => { (ev.target as Element).setPointerCapture(ev.pointerId); setDrag({ key: t.key, i: j, x0: ev.clientX, dt: 0 }) } : undefined}
                        onPointerMove={drag && drag.key === t.key && drag.i === j ? (ev) => setDrag({ ...drag, dt: toSec(ev.clientX - drag.x0) }) : undefined}
                        onPointerUp={drag && drag.key === t.key && drag.i === j ? finish : undefined} />
                      {typeof s.v === 'number' && X(s.b) - X(s.a) > 18 && <text className="tl-v" x={X(s.a) + 3} y={ry + 4}>{fmtV(s.v)}</text>}
                    </g>
                    )
                  })}
                  {moved?.[t.key] && onMove && (
                    <text className="tl-reset" x={RIGHT + 4} y={ry + 4} onClick={() => onMove(t.key, null)}>↺</text>
                  )}
                </g>
              ))}
            </g>
          ))}
          {snapRows.length > 0 && <text className="tl-group" x={12} y={snapHead + 4}>{lang === 'ru' ? 'Снапшоты: баффы взяты в начале полосы' : 'Snapshots: buffs taken where the bar starts'}</text>}
          {snapLayout.map(({ r, y: ry }, j) => {
            const c = members[r.member]
            const label = `${c.name[lang]}: ${sim.events.find((e) => e.member === r.member && e.id === r.hit)?.label ?? r.hit}`
            return (
              <g key={j}>
                <text className="tl-label" x={12} y={ry + 4}>{label.length > fit ? label.slice(0, fit - 1) + '…' : label}</text>
                {r.spans.map((sp, k) => (
                  <g key={k}>
                    <line className="tl-snap" x1={X(sp.a)} x2={X(sp.b)} y1={ry} y2={ry} stroke={eleColor[c.element]} />
                    <circle className="tl-snap-at" cx={X(sp.a)} cy={ry} r={4} fill={eleColor[c.element]}
                      onMouseEnter={(ev) => setHover({ x: ev.clientX, y: ev.clientY, text: [label, lang === 'ru' ? `баффы сняты на ${sp.a.toFixed(2)} с, удары до ${sp.b.toFixed(2)} с` : `buffs taken at ${sp.a.toFixed(2)}s, hits until ${sp.b.toFixed(2)}s`] })} />
                  </g>
                ))}
              </g>
            )
          })}
        </svg>
        {hover && (
          <div ref={tipRef} className="tl-tip" style={{ left: hover.x + 12, top: hover.y + 12 }}>
            {hover.text.map((l, i) => <div key={i} className={i === 1 ? 'num' : ''}>{l}</div>)}
          </div>
        )}
      </div>
    </section>
  )
}
