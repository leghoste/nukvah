// Phones: the team as four portraits in a row, like the party list at the side of the game's screen. One member's card
// shows at a time; the strip sticks to the top while the card scrolls, so switching is one tap from anywhere in it.
// Each portrait carries the member's share of the team's damage.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Lang, MemberInput } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import { imgUrl } from './icons'

export function PartyStrip({ lang, members, active, shares, onPick, onAdd, eleColor }: {
  lang: Lang
  members: MemberInput[]
  active: number
  shares: (number | null)[]
  onPick: (i: number) => void
  onAdd: () => void
  eleColor: Record<string, string>
}) {
  return (
    <div className="party-strip" role="tablist" aria-label={lang === 'ru' ? 'Отряд' : 'Team'}>
      {[0, 1, 2, 3].map((i) => {
        const m = members[i]
        if (!m) return (
          <button key={i} className="ps-slot ps-empty" onClick={onAdd} disabled={i > members.length} aria-label={lang === 'ru' ? 'Добавить персонажа' : 'Add a character'}>
            <span className="plus" aria-hidden="true">+</span>
          </button>
        )
        const c = getCharacter(m.key)
        const s = shares[i]
        return (
          <button key={i} role="tab" aria-selected={i === active} className={`ps-slot ${i === active ? 'on' : ''}`} onClick={() => onPick(i)}
            style={{ '--ele': eleColor[c.element] } as CSSProperties}>
            <span className="ps-face"><img src={imgUrl('s', m.key)} alt="" width={44} height={44} /></span>
            <span className="ps-name">{c.name[lang]}</span>
            {s !== null && <span className="ps-share"><i style={{ width: `${Math.max(2, s * 100)}%` }} /><b>{(s * 100).toFixed(s < 0.1 ? 1 : 0)}%</b></span>}
          </button>
        )
      })}
    </div>
  )
}

/** Phones: the team's result at the bottom edge while the result block itself is off the screen, so a change to a stat
 * up in a card shows its effect at once (the wide layout has the result beside the cards). A tap goes to the results. */
export function ResultBar({ lang, value, sig, total, dps, unit = 'DPS', parts, onOpen }: {
  lang: Lang
  /** the damage per rotation, for the change shown after an edit */
  value: number
  /** who is in the team: another team is not a change to this one, so no change is shown for it */
  sig: string
  total: string
  dps: string
  /** what `dps` is: DPS, or a nuke's window in seconds */
  unit?: string
  parts: { color: string; share: number }[]
  onOpen: () => void
}) {
  // the last change, shown for a moment next to the number (a stat typed in a card: up or down, and by how much)
  const prev = useRef(value)
  const prevSig = useRef(sig)
  const [delta, setDelta] = useState<{ v: number; n: number } | null>(null)
  useEffect(() => {
    if (prevSig.current !== sig) { prevSig.current = sig; prev.current = value; setDelta(null); return }
    if (prev.current && value !== prev.current) {
      const v = (value / prev.current - 1) * 100
      if (Math.abs(v) >= 0.05) setDelta((d) => ({ v, n: (d?.n ?? 0) + 1 }))
    }
    prev.current = value
  }, [value, sig])
  useEffect(() => {
    if (!delta) return
    const id = setTimeout(() => setDelta(null), 2600)
    return () => clearTimeout(id)
  }, [delta])
  return (
    <button className="result-bar" onClick={onOpen} aria-label={lang === 'ru' ? 'К результатам' : 'To the results'}>
      <span className="rb-big">{total}</span>
      {delta && <span key={delta.n} className={`rb-delta ${delta.v > 0 ? 'up' : 'down'}`}>{delta.v > 0 ? '▲' : '▼'} {Math.abs(delta.v).toLocaleString(lang, { maximumFractionDigits: 1 })}%</span>}
      <span className="rb-sub"><b>{dps}</b> {unit}</span>
      <span className="rb-mix" aria-hidden="true">{parts.map((p, i) => <i key={i} style={{ flexGrow: Math.max(0.01, p.share), background: p.color }} />)}</span>
      <span className="rb-go" aria-hidden="true">›</span>
    </button>
  )
}
