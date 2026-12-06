// The interface tour (app/tourState.ts has the why). One step at a time: a dashed frame round a zone of the page, a card by
// it with a line on what it is and a button to use it at once, and a light veil over the rest. The zone itself stays
// live: using it (or the card's button) puts the tour aside, leaving only the arrows in the corner to come back. A tap
// anywhere else is the next step, and after the last one the tour is over: a few taps skip it all. Also here: the
// first-visit question and the footer's "Reset the tour?" (both with Nahida, Max's picture).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Lang } from '../core/engine/types'
import { useBackdropClose } from './backdrop'
import { isNarrow, useNarrow } from './narrow'
import { RESTART_EVENT, restartTour, setTourAt, useTourState, type TourPage } from './tourState'
import { TOUR_STEPS, type TourStep } from './tourSteps'
import './tour.css'

const ART = `${import.meta.env.BASE_URL}img/ui/chibi-nahida.webp`
/** room between a zone and its frame */
const PAD = 6
/** a window or a sheet is open: the tour waits under it */
const MODALS = '[role="dialog"], [role="alertdialog"], .picker-backdrop, .sheet-backdrop, .alch-sheet'

type Box = { x: number; y: number; w: number; h: number }

/** the elements a step outlines: every match of its selectors inside its scope (the first visible one), visible ones only */
function zoneOf(step: TourStep): HTMLElement[] {
  const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  let root: ParentNode = document
  if (step.scope) {
    const s = [...document.querySelectorAll(step.scope)].find(shown)
    if (!s) return []
    root = s
  }
  return step.at.flatMap((q) => [...root.querySelectorAll<HTMLElement>(q)].filter(shown))
}

function boxOf(els: HTMLElement[]): Box | null {
  if (!els.length) return null
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
  for (const el of els) {
    const x = el.getBoundingClientRect()
    l = Math.min(l, x.left); t = Math.min(t, x.top); r = Math.max(r, x.right); b = Math.max(b, x.bottom)
  }
  return { x: l - PAD, y: t - PAD, w: r - l + PAD * 2, h: b - t + PAD * 2 }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** where the card goes: under the zone, else over it, else beside it, else at the screen's bottom over the zone; never
 * on the corner arrows */
function placeCard(b: Box, cw: number, ch: number, pill: DOMRect | null) {
  const M = 12, G = 14
  const vw = document.documentElement.clientWidth, vh = innerHeight
  const left = clamp(b.x, M, vw - cw - M)
  const under = pill && pill.left < left + cw && pill.right > left
  const bottom = under ? pill.top - 8 : vh - M
  // (over a zone at the screen's bottom, the card still keeps off the arrows)
  const lift = (top: number) => (under && top + ch > pill.top - 8 && top < pill.bottom ? Math.max(M, pill.top - 8 - ch) : top)
  if (b.y + b.h + G + ch <= bottom) return { left, top: b.y + b.h + G, side: 'below' }
  if (b.y - G - ch >= M) return { left, top: lift(b.y - G - ch), side: 'above' }
  const top = clamp(b.y, M, bottom - ch)
  if (b.x + b.w + G + cw <= vw - M) return { left: b.x + b.w + G, top, side: 'right' }
  if (b.x - G - cw >= M) return { left: b.x - G - cw, top, side: 'left' }
  return { left, top: bottom - ch, side: 'over' }
}

/** what the phone layout keeps over the page's bottom edge (the result bar, the tour's arrows) */
const bottomBars = () => (isNarrow() ? 96 : 0)
/** bars that stick to the top on a phone (the party strip, Alchemy's two cards, Allogenes' switch) */
const STICKY_TOP = '.party-strip, .alch-duel, .ab-switch'
/** the height those take over a zone that is not one of them */
function topBars(els: HTMLElement[]) {
  let r = 0
  for (const el of document.querySelectorAll<HTMLElement>(STICKY_TOP)) {
    if (els.some((z) => z.contains(el) || el.contains(z)) || getComputedStyle(el).position !== 'sticky') continue
    r = Math.max(r, el.offsetHeight + (parseFloat(getComputedStyle(el).top) || 0))
  }
  return r
}

/** the zone into view with room for its card, clear of the bars stuck to the screen's edges (a zone that is such a
 * fixed bar itself is on the screen already) */
function bringIntoView(els: HTMLElement[]) {
  const b = boxOf(els)
  if (!b || els.some((el) => getComputedStyle(el).position === 'fixed')) return
  const top = topBars(els) + 8
  const vh = innerHeight - bottomBars()
  const room = 190
  const fits = b.h + room + 32 < vh - top
  const seen = fits ? b.y >= top && b.y + b.h <= vh - 8 && (b.y + b.h + room <= vh || b.y - top >= room) : b.y >= top && b.y < vh * 0.35
  if (seen) return
  const y = fits ? scrollY + b.y - top - Math.max(8, (vh - top - b.h - room) / 2) : scrollY + b.y - Math.max(top, 72)
  scrollTo({ top: Math.max(0, y), behavior: 'smooth' })
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** One section's tour (drawn by the footer of every section, app/SiteFooter.tsx). */
export function Tour({ page, lang }: { page: TourPage; lang: Lang }) {
  const ru = lang === 'ru'
  const narrow = useNarrow()
  const saved = useTourState()
  const steps = useMemo(() => TOUR_STEPS[page].filter((s) => !s.only || (s.only === 'narrow') === narrow), [page, narrow])
  const at = saved.at?.[page] ?? 0
  const live = !!saved.on && at < steps.length
  // the step on the screen (or the last one shown, while the tour is aside), and whether it is aside
  const [cur, setCur] = useState<number | null>(null)
  const [aside, setAside] = useState(false)
  // where the zone is now, whether a window is open over the page, which steps have their zone on the page
  const [box, setBox] = useState<Box | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [here, setHere] = useState<boolean[]>([])

  const avail = useCallback((i: number) => !!steps[i] && zoneOf(steps[i]).length > 0, [steps])
  const finish = useCallback(() => { setTourAt(page, steps.length); setCur(null); setAside(false) }, [page, steps.length])
  const show = useCallback((i: number) => { setTourAt(page, i); setCur(i); setAside(false) }, [page])
  /** the next step with its zone on the page, in that direction (null: none) */
  const seek = useCallback((from: number, dir: 1 | -1) => {
    for (let i = from; i >= 0 && i < steps.length; i += dir) if (avail(i)) return i
    return null
  }, [steps.length, avail])
  const next = useCallback(() => {
    if (cur === null) return
    const n = seek(cur + 1, 1)
    if (n === null) finish(); else show(n)
  }, [cur, seek, finish, show])
  const prev = useCallback(() => {
    if (cur === null) return
    const p = seek(cur - 1, -1)
    if (p !== null) show(p)
    else if (aside) show(cur)
  }, [cur, aside, seek, show])
  /** the reader uses the zone: the tour steps aside, and this step counts as seen */
  const stepAside = useCallback(() => {
    if (cur === null) return
    setAside(true)
    if (cur + 1 >= steps.length) finish(); else setTourAt(page, cur + 1)
  }, [cur, steps.length, finish, page])

  // "Help" in the footer started it over (or the layout switched between computer and phone, with other steps): from
  // where the saved state says
  useEffect(() => {
    const again = () => { setCur(null); setAside(false) }
    addEventListener(RESTART_EVENT, again)
    return () => removeEventListener(RESTART_EVENT, again)
  }, [])
  useEffect(() => { setCur(null); setAside(false) }, [steps])

  // the tour starts (or comes back to where it was) once the section is drawn and no window is open
  useEffect(() => {
    if (!live || cur !== null) return
    let tries = 0
    const id = setInterval(() => {
      if (document.querySelector(MODALS)) return
      const i = seek(at, 1)
      // (a zone drawn a moment later, a section still loading its data or a slow phone: it keeps looking for a while;
      // a section whose zones never come is left as it was, not marked as seen, so the tour is there next time)
      if (i === null && ++tries < 40) return
      clearInterval(id)
      if (i !== null) show(i)
    }, 250)
    return () => clearInterval(id)
  }, [live, cur, at, seek, show])

  // the zone followed on every frame (scrolling, a layout that moves, pictures loading)
  useEffect(() => {
    if (cur === null || aside) return
    let raf = 0, last = '', n = 0
    const tick = () => {
      const b = boxOf(zoneOf(steps[cur]))
      const modal = !!document.querySelector(MODALS)
      const key = b ? `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)},${Math.round(b.h)},${modal}` : `-,${modal}`
      if (key !== last) { last = key; setBox(b); setBlocked(modal) }
      if (n++ % 30 === 0) setHere((h) => { const now = steps.map((_, i) => avail(i)); return now.join() === h.join() ? h : now })
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [cur, aside, steps, avail])

  // a new step: its zone into view
  useEffect(() => {
    if (cur === null || aside) return
    const t = setTimeout(() => bringIntoView(zoneOf(steps[cur])), 30)
    return () => clearTimeout(t)
  }, [cur, aside, steps])

  // a press inside the zone is the reader using it (with a mouse at once, for drags and lists that open on the press; on
  // a touch screen at the tap, so a swipe that starts on the zone only scrolls); the keys: arrows step, Escape ends it
  useEffect(() => {
    if (cur === null || aside || blocked) return
    const inZone = (t: EventTarget | null) => t instanceof Node && zoneOf(steps[cur]).some((el) => el.contains(t))
    const down = (e: Event) => { if ((e.type === 'click' || (e as PointerEvent).pointerType === 'mouse') && inZone(e.target)) stepAside() }
    const key = (e: KeyboardEvent) => {
      if (typing(e.target)) return
      if (e.key === 'ArrowRight') { e.preventDefault(); next() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev() }
      else if (e.key === 'Escape') finish()
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('click', down, true)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('click', down, true); document.removeEventListener('keydown', key) }
  }, [cur, aside, blocked, steps, stepAside, next, prev, finish])

  // the card's own size, for placing it
  const card = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 320, h: 150 })
  useLayoutEffect(() => {
    const el = card.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    if (w !== size.w || h !== size.h) setSize({ w, h })
  }, [cur, lang, aside, blocked, !!box, size.w, size.h]) // eslint-disable-line react-hooks/exhaustive-deps
  // the arrows keep above the footer once it scrolls into view, so its links stay free
  const [pillBottom, setPillBottom] = useState<number | undefined>(undefined)
  useEffect(() => {
    if (cur === null) return
    const on = () => {
      const foot = document.querySelector('.site-foot-row')?.getBoundingClientRect()
      const need = foot ? Math.round(innerHeight - foot.top + 10) : 0
      setPillBottom(need > (isNarrow() ? 80 : 20) ? need : undefined)
    }
    on()
    addEventListener('scroll', on, { passive: true })
    addEventListener('resize', on)
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on) }
  }, [cur, aside])
  // a step's first frame comes in with a short move from the last one; afterwards the frame follows the page at once
  const [moving, setMoving] = useState(false)
  useEffect(() => { setMoving(true); const t = setTimeout(() => setMoving(false), 360); return () => clearTimeout(t) }, [cur])

  if (!live || cur === null || !steps[cur]) return null
  const step = steps[cur]
  const onScreen = !aside && !blocked && !!box
  const goEl = step.go?.click ? document.querySelector<HTMLElement>(step.go.click) : null
  const go = step.go && (step.go.href || goEl) ? step.go : undefined
  const doGo = (e: MouseEvent) => {
    e.stopPropagation()
    if (!go) return
    stepAside()
    if (go.href) { location.hash = go.href; return }
    const el = document.querySelector<HTMLElement>(go.click!)
    if (!el) return
    el.click()
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { el.focus(); if (el instanceof HTMLInputElement) el.select() }
  }
  const shown = steps.map((_, i) => here[i] ?? true)
  const pos = onScreen ? placeCard(box, size.w, size.h, pill.current?.getBoundingClientRect() ?? null) : null
  // the card's pointer at the zone's middle, along the card's edge that faces it
  const arrow = pos && box ? (pos.side === 'below' || pos.side === 'above' ? clamp(box.x + box.w / 2 - pos.left, 22, size.w - 22) : clamp(box.y + box.h / 2 - pos.top, 22, size.h - 22)) : 0
  const vw = document.documentElement.clientWidth, vh = innerHeight
  // the veil with a hole where the zone is (taps through the hole reach the page)
  const hole = box ? `polygon(evenodd, 0 0, ${vw}px 0, ${vw}px ${vh}px, 0 ${vh}px, 0 0, ${box.x}px ${box.y}px, ${box.x}px ${box.y + box.h}px, ${box.x + box.w}px ${box.y + box.h}px, ${box.x + box.w}px ${box.y}px, ${box.x}px ${box.y}px)` : undefined
  // the frame keeps inside the screen's sides (a zone as wide as the phone's screen)
  const fl = box ? Math.max(box.x, 3) : 0
  const frameStyle = box ? { left: fl, top: box.y, width: Math.min(box.x + box.w, vw - 3) - fl, height: box.h } : undefined
  const first = seek(cur - 1, -1) === null
  const last = seek(cur + 1, 1) === null

  return createPortal(
    <>
      {onScreen && (
        <>
          <div className="tour-veil" style={{ clipPath: hole }} onClick={next} aria-hidden="true" />
          <div className={`tour-frame${moving ? ' moving' : ''}`} style={frameStyle} aria-hidden="true" />
          <div ref={card} key={cur} className={`tour-card side-${pos!.side}`} role="note" aria-live="polite" onClick={next}
            style={{ left: pos!.left, top: pos!.top, '--arrow': `${arrow}px` } as CSSProperties}>
            <b className="tour-title">{step.title[lang]}</b>
            <p>{step.text[lang]}</p>
            {go && <button type="button" className="tour-go" onClick={doGo}>{go.label[lang]}<span aria-hidden="true"> →</span></button>}
          </div>
        </>
      )}
      <div ref={pill} className={`tour-pill${onScreen ? ' over' : ''}`} style={pillBottom !== undefined ? { bottom: pillBottom } : undefined} role="group" aria-label={ru ? 'Обучение' : 'Tour'}>
        <button type="button" className="tour-arrow" onClick={prev} disabled={first && !aside} aria-label={ru ? 'Назад' : 'Back'}>‹</button>
        <span className="tour-dots">
          {steps.map((s, i) => shown[i] && (
            <button type="button" key={i} className={`tour-dot${i === cur ? ' on' : ''}${i < cur ? ' seen' : ''}`} onClick={() => show(i)} aria-label={s.title[lang]} aria-current={i === cur ? 'step' : undefined} title={s.title[lang]} />
          ))}
        </span>
        <button type="button" className={`tour-arrow${last ? ' end' : ''}`} onClick={next} aria-label={last ? (ru ? 'Готово' : 'Done') : (ru ? 'Дальше' : 'Next')}>{last ? '✓' : '›'}</button>
      </div>
    </>,
    document.body,
  )
}

/** The first-visit question (before "What shall we calculate?"): a click outside leaves it for the next visit. */
export function TourAsk({ lang, onAnswer, onLater }: { lang: Lang; onAnswer: (yes: boolean) => void; onLater: () => void }) {
  const ru = lang === 'ru'
  return (
    <TourDialog lang={lang} onClose={onLater} label={ru ? 'Обучение' : 'Tour'}
      title={ru ? 'Впервые здесь?' : 'First time here?'} text={ru ? 'Провести по интерфейсу?' : 'A walk through the interface?'}
      no={ru ? 'Пропустить' : 'Skip'} yes={ru ? 'Провести' : 'Start'} onNo={() => onAnswer(false)} onYes={() => onAnswer(true)} />
  )
}

/** "Help" in the footer: the tour from the start, after asking (Max's wording, 5 Dec 2026). */
export function TourReset({ lang, onClose, onDone }: { lang: Lang; onClose: () => void; onDone: () => void }) {
  const ru = lang === 'ru'
  return (
    <TourDialog lang={lang} onClose={onClose} label={ru ? 'Справка' : 'Help'}
      title={ru ? 'Сбросить обучение?' : 'Reset the tour?'} text={ru ? 'Провести по интерфейсу ещё раз?' : 'Walk through the interface once more?'}
      no={ru ? 'Отмена' : 'Cancel'} yes={ru ? 'Сбросить' : 'Reset'} onNo={onClose} onYes={() => { restartTour(); onDone() }} />
  )
}

function TourDialog({ onClose, label, title, text, no, yes, onNo, onYes }: {
  lang: Lang; onClose: () => void; label: string; title: string; text: string; no: string; yes: string; onNo: () => void; onYes: () => void
}) {
  const backdrop = useBackdropClose(onClose)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose }, [onClose])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])
  return createPortal(
    <div className="import-dialog tour-dialog" role="dialog" aria-modal="true" aria-label={label} {...backdrop}>
      <div className="tour-ask">
        <img className="tour-ask-art" src={ART} alt="" width={176} height={176} />
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="tour-ask-buttons">
          <button type="button" className="ghost" onClick={onNo}>{no}</button>
          <button type="button" onClick={onYes} autoFocus>{yes}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
