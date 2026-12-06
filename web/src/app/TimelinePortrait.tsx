// Phones: the rotation timeline turned on its side. Time runs down the screen (one second per row of a thumb's height),
// one column per member with their hits as bars (longer = more damage), the casts of a Skill or a Burst marked with the
// talent's icon, and their own buffs as thin stripes beside them; the team's and the enemy's effects run in the last
// column. A playhead line follows the thumb along the time ruler on the left (or jumps to a tap anywhere); the panel at
// the bottom edge reads out that moment: each member's hit, and which buffs were on. Read-only: moving buff windows
// stays a wide-window feature.
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import type { Rotation, RotationResult } from '../core/engine/rotation'
import type { Lang, MemberInput, Move } from '../core/engine/types'
import { getCharacter, getKit } from '../core/engine/registry'
import type { CondRow } from './calc'
import { fmtShort } from './i18n'
import { imgUrl, TalentIcon } from './icons'
import { CondIcon } from './MemberCard'
import { Sheet } from './Sheet'

const PX = 44 // pixels per second
const TOP = 10 // room above the first second

type Span = { a: number; b: number }
type Track = { key: string; label: string; owner: number; row?: CondRow; spans: Span[] }

/** the talent behind a hit, for its icon: Skill and Burst have their own, the rest is the weapon's attack */
const cellOf = (move: Move | undefined): 'skill' | 'burst' | 'auto' | null =>
  move === 'skill' || move === 'burst' ? move : move === 'normal' || move === 'charged' || move === 'plunging' ? 'auto' : null

export function TimelinePortrait({ lang, members, rotation, sim, conds, windows, eleColor }: {
  lang: Lang
  members: MemberInput[]
  rotation: Rotation
  sim: RotationResult
  conds: CondRow[]
  windows?: Record<string, Span[]>
  eleColor: Record<string, string>
}) {
  const ru = lang === 'ru'
  const end = Math.max(rotation.duration, ...sim.events.map((e) => e.t)) || 1
  const tracks = useMemo((): Track[] => {
    const byKey = new Map(conds.map((r) => [r.key, r]))
    const evs = [...rotation.events].sort((a, b) => a.t - b.t)
    const keys = new Set<string>()
    for (const e of evs) for (const k of Object.keys(e.conds ?? {})) keys.add(k)
    const out: Track[] = []
    for (const k of keys) {
      const row = byKey.get(k)
      // a condition no buff of this team reads has no name: it stays off the timeline (RotationTimeline.tsx does the same)
      if (!row) continue
      let spans: Span[] = windows?.[k] ?? []
      if (!spans.length) {
        spans = []
        let cur: Span | null = null
        evs.forEach((e, i) => {
          const v = e.conds?.[k]
          const on = typeof v === 'number' ? v > 0 : !!v
          const next = evs.at(i + 1)?.t ?? e.t
          if (on && cur) { cur.b = next; return }
          if (cur) { spans.push(cur); cur = null }
          if (on) cur = { a: e.t, b: Math.max(next, e.t + 0.05) }
        })
        if (cur) spans.push(cur)
      }
      if (spans.length) out.push({ key: k, label: row.track ?? row.label, owner: row.owner, row, spans })
    }
    return out
  }, [rotation, conds, windows])
  // each hit with its talent; a cast is the first hit of a Skill or a Burst after a pause of its own kind
  const hits = useMemo(() => {
    const moves = members.map((m) => new Map((getKit(m.key)?.hits ?? []).map((h) => [h.id, h.move])))
    const lastOf = new Map<string, number>()
    return sim.events.map((e) => {
      const cell = cellOf(moves[e.member]?.get(e.id))
      const k = `${e.member}|${cell}`
      const cast = (cell === 'skill' || cell === 'burst') && e.t - (lastOf.get(k) ?? -9) > 1.2
      if (cell) lastOf.set(k, e.t)
      return { ...e, cell, cast }
    })
  }, [sim, members])
  const maxHit = Math.max(1, ...sim.events.map((e) => e.dmg))
  // the stripes: only buffs that come and go (one on all rotation long says nothing about timing; it stays in the
  // reading panel), at most three per column, the ones with the most windows first
  const covered = (tr: Track) => tr.spans.reduce((a, x) => a + Math.min(end, x.b) - Math.max(0, x.a), 0) / end
  const stripes = (owner: number, n: number) => tracks.filter((tr) => tr.owner === owner && covered(tr) < 0.85).sort((a, b) => b.spans.length - a.spans.length).slice(0, n)
  // the playhead starts on the rotation's biggest hit
  const [at, setAt] = useState(() => hits.reduce((b, e) => (e.dmg > b.dmg ? e : b), { t: Math.min(9.5, end / 2), dmg: -1 }).t)
  const box = useRef<HTMLDivElement>(null)
  const scrub = useRef(false)
  const tAt = (clientY: number) => {
    const r = box.current!.getBoundingClientRect()
    return Math.max(0, Math.min(end, (clientY - r.top - TOP) / PX))
  }
  const down = (e: RPointerEvent<HTMLElement>) => { scrub.current = true; e.currentTarget.setPointerCapture(e.pointerId); setAt(tAt(e.clientY)) }
  const move = (e: RPointerEvent<HTMLElement>) => { if (scrub.current) setAt(tAt(e.clientY)) }
  const up = () => { scrub.current = false }
  const [buffsOpen, setBuffsOpen] = useState(false)

  // what happened around the playhead: each member's biggest hit within a quarter second, and the buffs that were on
  const near = members.map((_, i) => hits.filter((e) => e.member === i && Math.abs(e.t - at) <= 0.25).sort((a, b) => b.dmg - a.dmg)[0])
  const on = tracks.filter((tr) => tr.spans.some((s) => s.a <= at && at <= s.b))
  const SHOWN = 9
  const ticks = Array.from({ length: Math.floor(end) + 1 }, (_, i) => i)
  const sec = ru ? ' с' : 's'

  return (
    <section className="tlp">
      <h2>{ru ? 'Таймлайн ротации' : 'Rotation timeline'}</h2>
      <div className="tlp-heads">
        <span />
        {members.map((m, i) => (
          <span key={i} style={{ '--ele': eleColor[getCharacter(m.key).element] } as CSSProperties}><img src={imgUrl('s', m.key)} alt="" width={30} height={30} /></span>
        ))}
        <span className="tlp-team" title={ru ? 'Отряд и враг' : 'Team and enemy'}>✦</span>
      </div>
      <div className="tlp-body" ref={box} style={{ height: end * PX + TOP * 2 }} onPointerDown={(e) => { setAt(tAt(e.clientY)) }}>
        <div className="tlp-ruler" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {ticks.map((s) => <span key={s} style={{ top: s * PX + TOP }}>{s % 2 === 0 ? `${s}${sec}` : ''}</span>)}
        </div>
        {ticks.map((s) => <i key={s} className={`tlp-grid ${s % 5 === 0 ? 'major' : ''}`} style={{ top: s * PX + TOP }} />)}
        {members.map((m, i) => {
          const c = getCharacter(m.key)
          const own = stripes(i, 3)
          const left = 4 + own.length * 5
          return (
            <div key={i} className="tlp-col" style={{ '--ele': eleColor[c.element], gridColumn: i + 2 } as CSSProperties}>
              {own.map((tr, j) => tr.spans.map((s, k) => <b key={`${tr.key}-${k}`} className="tlp-buff" style={{ left: 2 + j * 5, top: s.a * PX + TOP, height: Math.max(3, (s.b - s.a) * PX) }} />))}
              {hits.filter((e) => e.member === i).map((e, k) => (
                <i key={k} className={`tlp-hit ${e.cell ?? ''}`} style={{ top: e.t * PX + TOP, left, width: `calc((100% - ${left + 4}px) * ${Math.max(0.12, Math.sqrt(e.dmg / maxHit))})` }} />
              ))}
              {hits.filter((e) => e.member === i && e.cast).map((e, k) => (
                <span key={`c${k}`} className="tlp-cast" style={{ top: e.t * PX + TOP, left: left - 2 }}>
                  <TalentIcon char={m.key} cell={e.cell as 'skill' | 'burst'} size={20} element={c.element} />
                </span>
              ))}
            </div>
          )
        })}
        <div className="tlp-col tlp-teamcol" style={{ gridColumn: members.length + 2 }}>
          {stripes(-1, 4).map((tr, j) => tr.spans.map((s, k) => <b key={`${tr.key}-${k}`} className="tlp-buff team" style={{ left: 3 + j * 6, top: s.a * PX + TOP, height: Math.max(3, (s.b - s.a) * PX) }} />))}
        </div>
        <div className="tlp-head" style={{ top: at * PX + TOP }}><span>{at.toLocaleString(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}{sec}</span></div>
      </div>
      <div className="tlp-read">
        <div className="tlp-read-hits">
          {members.map((m, i) => {
            const e = near[i]
            const c = getCharacter(m.key)
            return (
              <p key={i} className={e ? '' : 'none'} style={{ '--ele': eleColor[c.element] } as CSSProperties}>
                <img src={imgUrl('s', m.key)} alt="" width={24} height={24} />
                {e?.cell ? <TalentIcon char={m.key} cell={e.cell} weaponType={c.weaponType} size={20} element={c.element} /> : <i className="tlp-read-gap" />}
                {e ? <><span>{e.label}</span><b>{fmtShort(e.dmg, lang)}</b></> : <span>—</span>}
              </p>
            )
          })}
        </div>
        <button className="tlp-read-buffs" disabled={!on.length} onClick={() => setBuffsOpen(true)}>
          {on.length
            ? <>
              <span className="tlp-icons">{on.slice(0, SHOWN).map((tr) => tr.row
                ? <CondIcon key={tr.key} row={tr.row} m={members[tr.owner]} />
                : <i key={tr.key} className="tlp-dot" />)}</span>
              <span className="tlp-count">{ru ? `Баффов: ${on.length}` : `Buffs: ${on.length}`} ›</span>
            </>
            : <span className="tlp-count">{ru ? 'Баффов нет' : 'No buffs'}</span>}
        </button>
      </div>
      {buffsOpen && (
        <Sheet onClose={() => setBuffsOpen(false)} className="tlp-buffs-sheet" label={ru ? 'Баффы' : 'Buffs'}
          title={<>{ru ? 'Баффы на' : 'Buffs at'} {at.toLocaleString(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}{sec}</>}>
          <ul className="tlp-buff-list">
            {on.map((tr) => (
              <li key={tr.key}>
                {tr.row ? <CondIcon row={tr.row} m={members[tr.owner]} /> : <i className="tlp-dot" />}
                <span>{tr.label}</span>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </section>
  )
}
