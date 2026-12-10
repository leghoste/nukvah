// The team's card as a picture (Max, 6 Dec 2026): a PNG to post anywhere. Top: the damage per rotation and the DPS;
// left: the members (portrait, constellation, talents, weapon, set, stats); right: the damage piling up over the
// rotation, and a QR code with the site's mark in the middle that opens this team, rotation and stats in the
// calculator (the short link, core of app/shortLink.ts); bottom: the rotation, a portrait and then that member's
// actions. All on the site's own background (the link preview's, web/public/og.png).
// Drawn on a canvas with the site's own files (same origin: the canvas stays readable for toBlob).
import { encode } from 'uqr'
import type { Lang, MemberInput, Stats } from '../core/engine/types'
import { getCharacter, getKit } from '../core/engine/registry'
import { fmtShort, fmtStat } from './i18n'
import { ICON_FAINT, ICON_PATHS } from './iconPaths'
import { imgUrl } from './icons'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'

const weapons = weaponsJson as unknown as Record<string, { name: Record<Lang, string>; rarity: number }>
const sets = setsJson as unknown as Record<string, { name: Record<Lang, string> }>

/** what the card shows (App.tsx gathers it from the calculator's results) */
export interface CardInput {
  lang: Lang
  /** the team's name, or its members' names */
  title: string
  /** damage of one rotation, and the DPS */
  total: number
  dps: number
  /** seconds of one rotation */
  seconds: number
  /** a nuke (Rotation.once): damage from the fight's start to its last hit, shown without DPS */
  once?: boolean
  /** rotations the chart covers (some presets hold two: Fischl's Skill and Burst on alternate ones) */
  rotations: number
  members: { m: MemberInput; stats: Stats; dmg: number; share: number }[]
  /** the rotation's hits: time (s), member, damage */
  events: { t: number; member: number; dmg: number }[]
  /** seconds the chart covers */
  duration: number
  /** the actions in order (the rotation panel's list) */
  actions: { member: number; a: string; label?: string }[]
  /** the short link the QR code opens; none: no QR code (the site's Worker did not answer) */
  link?: string
}

// ---- pure parts (tested in shareCard.test.ts) ----

const ELE: Record<string, [string, string]> = {
  pyro: ['#d2532f', '#ff8a5c'], hydro: ['#1f7fc9', '#4cc2ff'], electro: ['#8a55cf', '#cf9bff'], cryo: ['#2f98b5', '#a4ecff'],
  anemo: ['#1f957a', '#74e8c4'], geo: ['#b5801a', '#ffcf5a'], dendro: ['#5f8f1c', '#b1e04a'], physical: ['#70788a', '#cfd3dd'],
}
/** each member's colour on the card: their element's, a lighter shade for a second member of the same element */
export function memberColors(elements: string[]): string[] {
  const seen: Record<string, number> = {}
  return elements.map((e) => {
    const n = (seen[e] = (seen[e] ?? 0) + 1)
    const [base, bright] = ELE[e] ?? ELE.physical
    return n === 1 ? bright : n === 2 ? mix(bright, '#ffffff', 0.45) : mix(base, '#000000', 0.15)
  })
}
function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [x, y] = [p(a), p(b)]
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

/** gridline steps for an axis up to `max`: 1, 2 or 5 times a power of ten, about `n` of them */
export function niceStep(max: number, n = 4): number {
  if (!(max > 0)) return 1
  const raw = max / n
  const p = 10 ** Math.floor(Math.log10(raw))
  const f = raw / p
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p
}

const ACT: Record<string, Record<Lang, string>> = {
  skill: { en: 'E', ru: 'E' }, burst: { en: 'Q', ru: 'Q' }, charge: { en: 'CA', ru: 'заряж.' }, aim: { en: 'aim', ru: 'прицел' },
  high_plunge: { en: 'plunge', ru: 'падение' }, low_plunge: { en: 'low plunge', ru: 'низк. падение' },
  dash: { en: 'dash', ru: 'рывок' }, jump: { en: 'jump', ru: 'прыжок' }, walk: { en: 'walk', ru: 'шаг' },
  // (a stay on the field: Mizuki in Dreamdrifter)
  wait: { en: 'in Skill', ru: 'в навыке' },
}
export type ActKind = 'skill' | 'burst' | 'auto' | 'move'
/** one action's picture and label: the talent's icon for a Skill or a Burst, the weapon's for attacks */
export function actionCell(a: string, lang: Lang, label?: string): { kind: ActKind; label: string } {
  const base = a.replace(/[:[].*$/, '')
  const kind: ActKind = base === 'skill' || base === 'wait' ? 'skill' : base === 'burst' ? 'burst' : /^(attack|charge|aim|high_plunge|low_plunge)$/.test(base) ? 'auto' : 'move'
  if (label) return { kind, label }
  const hold = /hold=([1-9])/.exec(a)?.[1]
  if (base === 'attack') return { kind, label: `N${/^attack:(\d+)/.exec(a)?.[1] ?? '1'}` }
  if (base === 'skill' && hold) return { kind, label: lang === 'ru' ? 'E удерж.' : 'hold E' }
  if (base === 'aim' && hold) return { kind, label: `${ACT.aim[lang]} ${hold}` }
  return { kind, label: ACT[base]?.[lang] ?? base }
}

export type Cell = { kind: ActKind; label: string; n: number; dash: boolean }
/** a combo repeated in a row, drawn once with ×n (Hu Tao's N1 CA seven times) */
export type Combo = { combo: Cell[]; n: number }
const sameCell = (a: Cell, b: Cell) => a.label === b.label && a.kind === b.kind && a.n === b.n
/** a member's cells with every combo of 2 to 4 actions repeated in a row folded into one ×n (the fold covering the
 * most cells wins) */
export function foldCombos(cells: Cell[]): (Cell | Combo)[] {
  const out: (Cell | Combo)[] = []
  let i = 0
  while (i < cells.length) {
    let best: { len: number; reps: number } | null = null
    for (let len = 2; len <= 4; len++) {
      let reps = 1
      while (i + (reps + 1) * len <= cells.length && cells.slice(i, i + len).every((c, k) => sameCell(c, cells[i + reps * len + k]))) reps++
      if (reps >= 2 && (!best || reps * len > best.reps * best.len)) best = { len, reps }
    }
    if (best) { out.push({ combo: cells.slice(i, i + best.len), n: best.reps }); i += best.len * best.reps }
    else out.push(cells[i++])
  }
  return out
}

/** the rotation as the card draws it: a portrait, then that member's actions; the same action in a row is one cell ×n,
 * a combo repeated in a row is drawn once ×n */
export function rotationSegments(actions: CardInput['actions'], lang: Lang): { member: number; cells: (Cell | Combo)[] }[] {
  const out: { member: number; cells: Cell[] }[] = []
  for (const x of actions) {
    const c = actionCell(x.a, lang, x.label)
    let seg = out.at(-1)
    if (!seg || seg.member !== x.member) out.push((seg = { member: x.member, cells: [] }))
    // (gcsim's `charge:3` is three Charged Attacks; `attack:3` is the string up to N3, one cell)
    const times = /^attack(?![a-z_])/.test(x.a) ? 1 : +(/^[a-z_]+:(\d+)/.exec(x.a)?.[1] ?? 1)
    const last = seg.cells.at(-1)
    if (last && last.label === c.label && last.kind === c.kind) last.n += times
    else seg.cells.push({ ...c, n: times, dash: isDash(x.a) })
  }
  return out.map((sg) => ({ member: sg.member, cells: foldCombos(sg.cells) }))
}

/** the talent levels the game shows: +3 from the third and the fifth constellations where the kit has them */
export function shownTalents(m: MemberInput): { auto: [number, boolean]; skill: [number, boolean]; burst: [number, boolean] } {
  const kit = getKit(m.key)
  const at = (t: 'auto' | 'skill' | 'burst'): [number, boolean] => {
    const up = (m.constellation >= 3 && kit?.c3 === t ? 3 : 0) + (m.constellation >= 5 && kit?.c5 === t ? 3 : 0)
    return [m.talents[t] + up, up > 0]
  }
  return { auto: at('auto'), skill: at('skill'), burst: at('burst') }
}

/** the QR code's modules for the link: error correction Q (a quarter of the code can be lost: the mark in the middle
 * covers under a tenth); a short link fits version 4 (33×33), whose centre holds no alignment pattern */
export function qrOf(link: string): boolean[][] {
  return encode(link, { ecc: 'Q', border: 0 }).data
}

// ---- drawing ----

const W = 1400
const PAD = 44
const GOLD = '#d3bc8e', GOLD_HI = '#f3dfae', PARCH = '#ece5d8', PARCH_HI = '#f6f1e6', NIGHT = '#131027'
const DISPLAY = 'Philosopher, "Golos Text", serif'
const TEXT = '"Golos Text", system-ui, sans-serif'
const TALENT_CELLS = ['skill', 'burst'] as const

type Ctx = CanvasRenderingContext2D

const images = new Map<string, Promise<HTMLImageElement | null>>()
function img(url: string): Promise<HTMLImageElement | null> {
  let p = images.get(url)
  if (!p) {
    p = new Promise((resolve) => {
      const im = new Image()
      im.decoding = 'async'
      im.onload = () => resolve(im)
      im.onerror = () => resolve(null)
      im.src = url
    })
    images.set(url, p)
  }
  return p
}

async function fontsReady(lang: Lang) {
  const sample = lang === 'ru' ? 'Урон за ротацию Nukvah 0123456789' : 'Damage per rotation Nukvah 0123456789'
  await Promise.all([
    `700 40px Philosopher`, `400 20px Philosopher`, `400 15px "Golos Text"`, `500 15px "Golos Text"`, `600 15px "Golos Text"`, `700 15px "Golos Text"`,
  ].map((f) => document.fonts.load(f, sample).catch(() => [])))
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
}

/** text cut to `max` pixels with an ellipsis */
function fit(c: Ctx, s: string, max: number): string {
  if (c.measureText(s).width <= max) return s
  let lo = 0, hi = s.length
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c.measureText(s.slice(0, mid) + '…').width <= max) lo = mid; else hi = mid - 1 }
  return s.slice(0, lo).trimEnd() + '…'
}
/** the font size (down to `min`) at which `s` fits `max` pixels */
function fitSize(c: Ctx, s: string, max: number, size: number, min: number, font: (px: number) => string): number {
  for (let px = size; px > min; px -= 1) { c.font = font(px); if (c.measureText(s).width <= max) return px }
  c.font = font(min)
  return min
}
/** text in up to `lines` lines of `max` pixels (the last one cut) */
function wrap(c: Ctx, s: string, max: number, lines: number): string[] {
  if (lines <= 1) return [fit(c, s, max)]
  const words = s.split(' ')
  const out: string[] = []
  let cur = ''
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i]
    if (!cur || c.measureText(next).width <= max) { cur = next; continue }
    out.push(cur)
    // (the last line takes the rest, cut)
    if (out.length === lines - 1) { cur = words.slice(i).join(' '); break }
    cur = words[i]
  }
  out.push(fit(c, cur, max))
  return out
}

/** the site's mark (app/Brand.tsx Mark): an open halo, a star rising through its gap, three lamps; in a 48 box */
function mark(c: Ctx, x: number, y: number, size: number) {
  c.save()
  c.translate(x, y)
  c.scale(size / 48, size / 48)
  const g = c.createLinearGradient(0, 0, 0, 48)
  g.addColorStop(0, '#fff3cf'); g.addColorStop(0.55, '#f0cf86'); g.addColorStop(1, '#b98a3e')
  c.strokeStyle = g
  c.lineCap = 'round'
  c.lineWidth = 2.4
  c.stroke(new Path2D('M33.2 10.9 A17 17 0 1 1 14.8 10.9'))
  c.lineWidth = 1
  c.globalAlpha = 0.7
  c.stroke(new Path2D('M36.9 17.5 A13 13 0 0 1 37 30.2 M11.1 17.5 A13 13 0 0 0 11 30.2'))
  c.globalAlpha = 1
  c.fillStyle = g
  c.fill(new Path2D('M24 1 C24.8 12 27.5 17.6 34 19 C27.5 20.4 24.8 26 24 37 C23.2 26 20.5 20.4 14 19 C20.5 17.6 23.2 12 24 1 Z'))
  c.fillStyle = '#f0cf86'
  for (const [cx, cy, r] of [[7, 25, 1.7], [41, 25, 1.7], [24, 42, 1.9]]) { c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill() }
  c.restore()
}

/** "N◆kvah": the name in Philosopher with the mark as its u, as in the link preview; returns its width */
function wordmark(c: Ctx, right: number, baseline: number, px: number): number {
  c.font = `700 ${px}px ${DISPLAY}`
  const n = c.measureText('N').width, rest = c.measureText('kvah').width
  const s = px * 0.92
  const w = n + s * 0.78 + rest
  const x = right - w
  c.save()
  c.shadowColor = 'rgba(243, 223, 174, .45)'
  c.shadowBlur = px * 0.35
  c.fillStyle = GOLD_HI
  c.textBaseline = 'alphabetic'
  c.fillText('N', x, baseline)
  c.fillText('kvah', x + n + s * 0.78, baseline)
  c.restore()
  mark(c, x + n - s * 0.11, baseline - s * 0.9, s)
  return w
}

/** the site's background: night violet, a glow from the top, thin arcs, a double frame (web/public/og.png) */
function background(c: Ctx, h: number) {
  const g = c.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#221a3d'); g.addColorStop(0.45, '#181230'); g.addColorStop(1, '#100c20')
  c.fillStyle = g
  c.fillRect(0, 0, W, h)
  const glow = c.createRadialGradient(W * 0.42, -60, 0, W * 0.42, -60, 640)
  glow.addColorStop(0, 'rgba(140, 104, 132, .55)'); glow.addColorStop(0.55, 'rgba(96, 70, 112, .18)'); glow.addColorStop(1, 'rgba(60, 40, 90, 0)')
  c.fillStyle = glow
  c.fillRect(0, 0, W, h)
  c.save()
  c.strokeStyle = 'rgba(211, 188, 142, .09)'
  c.lineWidth = 1
  for (const r of [560, 760, 980, 1240]) { c.beginPath(); c.arc(W * 0.42, -260, r, 0, Math.PI * 2); c.stroke() }
  for (const r of [420, 640]) { c.beginPath(); c.arc(W + 80, h + 60, r, 0, Math.PI * 2); c.stroke() }
  c.restore()
  c.strokeStyle = 'rgba(211, 188, 142, .32)'
  c.lineWidth = 1
  c.strokeRect(14.5, 14.5, W - 29, h - 29)
  c.strokeStyle = 'rgba(211, 188, 142, .16)'
  c.strokeRect(19.5, 19.5, W - 39, h - 39)
}

/** the site's divider (app/Brand.tsx Divider): a thin gold line fading at its ends, a four-pointed spark near each */
function divider(c: Ctx, x1: number, x2: number, y: number) {
  const g = c.createLinearGradient(x1, 0, x2, 0)
  g.addColorStop(0, 'rgba(211, 188, 142, 0)'); g.addColorStop(0.15, 'rgba(211, 188, 142, .55)'); g.addColorStop(0.85, 'rgba(211, 188, 142, .55)'); g.addColorStop(1, 'rgba(211, 188, 142, 0)')
  c.fillStyle = g
  c.fillRect(x1, y, x2 - x1, 1)
  const star = new Path2D('M12 0 C12.9 7.2 16.8 11.1 24 12 C16.8 12.9 12.9 16.8 12 24 C11.1 16.8 7.2 12.9 0 12 C7.2 11.1 11.1 7.2 12 0 Z')
  c.fillStyle = GOLD_HI
  for (const x of [x1 + (x2 - x1) * 0.13, x1 + (x2 - x1) * 0.87]) {
    c.save(); c.translate(x - 7, y - 6.5); c.scale(14 / 24, 14 / 24); c.fill(star); c.restore()
  }
}

function panel(c: Ctx, x: number, y: number, w: number, h: number, title?: string, note?: string) {
  rr(c, x, y, w, h, 14)
  c.fillStyle = 'rgba(17, 13, 34, .72)'
  c.fill()
  c.strokeStyle = 'rgba(211, 188, 142, .32)'
  c.lineWidth = 1
  rr(c, x + 0.5, y + 0.5, w - 1, h - 1, 14)
  c.stroke()
  if (!title) return
  c.font = `700 19px ${DISPLAY}`
  c.fillStyle = GOLD_HI
  c.textBaseline = 'alphabetic'
  c.fillText(title, x + 20, y + 33)
  if (note) {
    const tw = c.measureText(title).width
    c.font = `400 14px ${TEXT}`
    c.fillStyle = 'rgba(236, 229, 216, .55)'
    c.fillText(note, x + 20 + tw + 10, y + 33)
  }
}

const RARITY: Record<number, [string, string, string]> = {
  5: ['#6a4a31', '#b47a3c', '#dba75c'], 4: ['#4b436e', '#8368ae', '#ab8dd2'], 3: ['#3d5876', '#5490b6', '#73b6d6'], 2: ['#3d6351', '#5f9a78', '#5f9a78'], 1: ['#5a5f6e', '#7d8291', '#9a9faf'],
}
/** an item square on its rarity's gradient (the site's .tile) */
function tile(c: Ctx, x: number, y: number, s: number, rarity: number, im: HTMLImageElement | null, r = 8) {
  const [a, b, d] = RARITY[rarity] ?? RARITY[4]
  const g = c.createLinearGradient(x, y, x + s * 0.34, y + s)
  g.addColorStop(0, a); g.addColorStop(0.62, b); g.addColorStop(1, d)
  c.save()
  rr(c, x, y, s, s, r)
  c.fillStyle = g
  c.fill()
  c.clip()
  if (im) c.drawImage(im, x, y, s, s)
  c.restore()
}

/** a talent icon in the game's dark round badge (the site's .talent-badge); a strip cell or a whole picture */
function badge(c: Ctx, cx: number, cy: number, d: number, im: HTMLImageElement | null, cell?: number, cells = 11, ring?: string) {
  c.save()
  c.beginPath()
  c.arc(cx, cy, d / 2, 0, Math.PI * 2)
  const g = c.createRadialGradient(cx, cy - d * 0.15, 0, cx, cy, d / 2)
  g.addColorStop(0, '#4b4275'); g.addColorStop(0.75, '#211b3c'); g.addColorStop(1, '#211b3c')
  c.fillStyle = g
  c.fill()
  c.strokeStyle = ring ?? 'rgba(211, 188, 142, .7)'
  c.lineWidth = ring ? 1.6 : 1.2
  c.stroke()
  if (im) {
    const inner = d * 0.8
    if (cell !== undefined) {
      const cw = im.width / cells
      c.drawImage(im, cell * cw, 0, cw, im.height, cx - inner / 2, cy - inner / 2, inner, inner)
    } else c.drawImage(im, cx - inner / 2, cy - inner / 2, inner, inner)
  }
  c.restore()
}

/** a stat's glyph (the site's StatIcon) */
function glyph(c: Ctx, name: string, x: number, y: number, s: number, color: string) {
  const d = ICON_PATHS[name]
  if (!d) return
  c.save()
  c.translate(x, y)
  c.scale(s / 24, s / 24)
  c.fillStyle = color
  if (ICON_FAINT[name]) { c.globalAlpha = 0.5; c.fill(new Path2D(ICON_FAINT[name])); c.globalAlpha = 1 }
  c.fill(new Path2D(d))
  c.restore()
}
const STAT_GLYPH: Record<string, string> = { hp: 'hp', atk: 'atk', def: 'def', eleMas: 'eleMas', critRate_: 'critRate', critDMG_: 'critDmg', enerRech_: 'enerRech' }

const GAME_ELE: Record<string, string> = { pyro: 'Fire', hydro: 'Water', anemo: 'Wind', electro: 'Electric', dendro: 'Grass', cryo: 'Ice', geo: 'Rock' }

async function memberRow(c: Ctx, input: CardInput, i: number, x: number, y: number, w: number, h: number, color: string) {
  const { lang } = input
  const { m, stats, dmg, share } = input.members[i]
  const ch = getCharacter(m.key)
  const [card, face, eleIcon, strip, weaponIm, autoIm] = await Promise.all([
    img(imgUrl('n', m.key)), img(imgUrl('cl', m.key)), GAME_ELE[ch.element] ? img(imgUrl('ui', `Element_${GAME_ELE[ch.element]}`)) : null,
    img(imgUrl('t', m.key)), img(imgUrl('w', m.weapon.key)), img(imgUrl('ui', ch.weaponType ?? 'sword')),
  ])
  const setKeys = Object.entries(m.artifacts.sets).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([k]) => k)
  const setIms = await Promise.all(setKeys.map((k) => img(imgUrl('a', k))))

  // the row: the character's namecard under a dark veil, as on the site's member cards
  c.save()
  rr(c, x, y, w, h, 14)
  c.clip()
  c.fillStyle = '#231c40'
  c.fillRect(x, y, w, h)
  if (card) {
    const s = Math.max(w / card.width, h / card.height)
    c.drawImage(card, x + w - card.width * s, y + (h - card.height * s) / 2, card.width * s, card.height * s)
  }
  const veil = c.createLinearGradient(x, 0, x + w, 0)
  veil.addColorStop(0, 'rgba(24, 19, 46, .97)'); veil.addColorStop(0.5, 'rgba(24, 19, 46, .9)'); veil.addColorStop(1, 'rgba(24, 19, 46, .62)')
  c.fillStyle = veil
  c.fillRect(x, y, w, h)
  const tint = c.createRadialGradient(x, y + h / 2, 0, x, y + h / 2, 220)
  tint.addColorStop(0, `${color}55`); tint.addColorStop(1, `${color}00`)
  c.fillStyle = tint
  c.fillRect(x, y, w, h)
  // the member's share of the damage along the bottom edge, in the chart's colour
  c.fillStyle = 'rgba(255, 255, 255, .07)'
  c.fillRect(x, y + h - 4, w, 4)
  c.fillStyle = color
  c.fillRect(x, y + h - 4, w * Math.max(0, Math.min(1, share)), 4)
  c.restore()
  rr(c, x + 0.5, y + 0.5, w - 1, h - 1, 14)
  c.strokeStyle = 'rgba(211, 188, 142, .35)'
  c.lineWidth = 1
  c.stroke()

  // portrait, element, constellation
  const ps = 94, px = x + 14, py = y + 12
  tile(c, px, py, ps, ch.rarity, face, 12)
  if (eleIcon) {
    c.save()
    c.beginPath(); c.arc(px + 4, py + 4, 15, 0, Math.PI * 2)
    c.fillStyle = 'rgba(20, 16, 40, .85)'; c.fill()
    c.drawImage(eleIcon, px - 9, py - 9, 26, 26)
    c.restore()
  }
  const cons = `C${m.constellation}`
  c.font = `700 16px ${DISPLAY}`
  const cw = Math.max(34, c.measureText(cons).width + 16)
  rr(c, px + ps - cw + 6, py + ps - 18, cw, 26, 13)
  c.fillStyle = '#1c1740'; c.fill()
  c.strokeStyle = m.constellation ? GOLD_HI : 'rgba(211, 188, 142, .6)'; c.lineWidth = 1.2; c.stroke()
  c.fillStyle = m.constellation ? GOLD_HI : PARCH
  c.textAlign = 'center'
  c.fillText(cons, px + ps - cw / 2 + 6, py + ps + 1)
  c.textAlign = 'left'

  // name, level, talents
  const nx = x + 124, nw = 206
  const name = ch.name[lang]
  const npx = fitSize(c, name, nw, 24, 16, (p) => `700 ${p}px ${DISPLAY}`)
  c.font = `700 ${npx}px ${DISPLAY}`
  c.fillStyle = PARCH_HI
  c.fillText(fit(c, name, nw), nx, y + 38)
  c.font = `500 13px ${TEXT}`
  c.fillStyle = 'rgba(211, 188, 142, .9)'
  c.fillText(`${lang === 'ru' ? 'Ур.' : 'Lv.'} ${m.level}`, nx, y + 58)
  const tl = shownTalents(m)
  ;(['auto', 'skill', 'burst'] as const).forEach((t, k) => {
    const bx = nx + 17 + k * 68, by = y + 88
    badge(c, bx, by, 34, t === 'auto' ? autoIm : strip, t === 'auto' ? undefined : TALENT_CELLS.indexOf(t))
    const [lv, up] = tl[t]
    c.font = `700 18px ${DISPLAY}`
    c.fillStyle = up ? '#7fd8ff' : PARCH_HI
    c.fillText(String(lv), bx + 22, by + 7)
  })

  // weapon and set
  const gx = x + 342, gw = 246
  const wpn = weapons[m.weapon.key]
  tile(c, gx, y + 12, 50, wpn?.rarity ?? 4, weaponIm)
  c.font = `600 14px ${TEXT}`
  c.fillStyle = PARCH_HI
  const wname = wrap(c, wpn?.name[lang] ?? m.weapon.key, gw - 62, 2)
  wname.forEach((l, j) => c.fillText(l, gx + 60, y + (wname.length > 1 ? 28 : 32) + j * 17))
  c.font = `500 13px ${TEXT}`
  c.fillStyle = 'rgba(211, 188, 142, .9)'
  c.fillText(`R${m.weapon.refinement} · ${lang === 'ru' ? 'Ур.' : 'Lv.'} ${m.weapon.level}`, gx + 60, y + (wname.length > 1 ? 62 : 52))
  if (setKeys.length) {
    const sy = y + 70
    setKeys.slice(0, 2).forEach((_, j) => {
      const s = setIms[j]
      const ix = gx + j * 22
      rr(c, ix, sy, 40, 40, 8)
      c.fillStyle = 'rgba(20, 16, 40, .7)'; c.fill()
      c.strokeStyle = 'rgba(211, 188, 142, .45)'; c.lineWidth = 1; c.stroke()
      if (s) c.drawImage(s, 0, 0, s.width / 5, s.height, ix + 1, sy + 1, 38, 38)
    })
    const tx = gx + (setKeys.length > 1 ? 82 : 60)
    c.font = `500 13px ${TEXT}`
    c.fillStyle = PARCH
    if (setKeys.length === 1) {
      const n = m.artifacts.sets[setKeys[0]]
      const lines = wrap(c, sets[setKeys[0]]?.name[lang] ?? setKeys[0], gw - (tx - gx), 2)
      lines.forEach((l, j) => c.fillText(l, tx, sy + (lines.length === 1 ? 25 : 16 + j * 17)))
      c.font = `700 12px ${TEXT}`
      c.fillStyle = GOLD_HI
      c.fillText(`${n}`, gx + 31, sy + 37)
    } else {
      setKeys.slice(0, 2).forEach((k, j) => {
        c.fillText(fit(c, `2 · ${sets[k]?.name[lang] ?? k}`, gw - (tx - gx)), tx, sy + 16 + j * 17)
      })
    }
  } else {
    c.font = `500 13px ${TEXT}`
    c.fillStyle = 'rgba(236, 229, 216, .5)'
    c.fillText(lang === 'ru' ? 'Без сета' : 'No set', gx, y + 94)
  }

  // stats: the character screen's eight, in two columns
  const sx = x + 604, colW = 96
  const eleKey = `${ch.element}_dmg_`
  const rows: [string, string][] = [['hp', 'atk'], ['def', 'eleMas'], ['critRate_', 'critDMG_'], ['enerRech_', eleKey]]
  rows.forEach((pair, r) => pair.forEach((k, col) => {
    const cx = sx + col * colW, cy = y + 16 + r * 24
    const ele = k === eleKey
    glyph(c, ele ? ch.element : STAT_GLYPH[k], cx, cy, 15, ele ? (ELE[ch.element]?.[1] ?? GOLD) : GOLD)
    c.font = `600 15px ${TEXT}`
    c.fillStyle = PARCH_HI
    c.fillText(fmtStat(k, stats[k] ?? 0, lang), cx + 21, cy + 13)
  }))

  // share of the team's damage
  c.textAlign = 'right'
  c.font = `700 21px ${DISPLAY}`
  c.fillStyle = color
  c.fillText(`${(share * 100).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`, x + w - 16, y + 40)
  c.font = `500 13px ${TEXT}`
  c.fillStyle = 'rgba(236, 229, 216, .7)'
  c.fillText(fmtShort(dmg, lang), x + w - 16, y + 60)
  c.textAlign = 'left'
}

async function chart(c: Ctx, input: CardInput, x: number, y: number, w: number, h: number, colors: string[]) {
  const { lang } = input
  const ru = lang === 'ru'
  panel(c, x, y, w, h, ru ? 'Накопленный урон' : 'Damage over time', input.rotations > 1 ? (ru ? `${input.rotations} ротации` : `${input.rotations} rotations`) : undefined)
  const L = x + 64, R = x + w - 46, T = y + 56, B = y + h - 40
  const dur = Math.max(1, input.duration)
  const n = input.members.length
  // cumulative damage per member, sampled every 0.1 s, stacked in member order
  const steps = Math.max(2, Math.ceil(dur / 0.1))
  const ev = [...input.events].sort((a, b) => a.t - b.t)
  const cum: number[][] = Array.from({ length: n }, () => new Array(steps + 1).fill(0))
  const run = new Array(n).fill(0)
  let j = 0
  for (let s = 0; s <= steps; s++) {
    const t = (s / steps) * dur
    while (j < ev.length && ev[j].t <= t + 1e-9) { if (ev[j].member < n) run[ev[j].member] += ev[j].dmg; j++ }
    for (let k = 0; k < n; k++) cum[k][s] = run[k]
  }
  while (j < ev.length) { if (ev[j].member < n) run[ev[j].member] += ev[j].dmg; j++ }
  for (let k = 0; k < n; k++) cum[k][steps] = run[k]
  const top = run.reduce((a, b) => a + b, 0)
  const step = niceStep(top, 4)
  const ymax = Math.max(step, Math.ceil(top / step) * step)
  const X = (s: number) => L + (s / steps) * (R - L)
  const Y = (v: number) => B - (v / ymax) * (B - T)

  // grid
  c.font = `400 12px ${TEXT}`
  c.textAlign = 'right'
  for (let v = 0; v <= ymax + 1e-6; v += step) {
    c.strokeStyle = v === 0 ? 'rgba(211, 188, 142, .35)' : 'rgba(211, 188, 142, .12)'
    c.lineWidth = 1
    c.beginPath(); c.moveTo(L, Math.round(Y(v)) + 0.5); c.lineTo(R, Math.round(Y(v)) + 0.5); c.stroke()
    c.fillStyle = 'rgba(236, 229, 216, .55)'
    c.fillText(v ? fmtShort(v, lang) : '0', L - 8, Y(v) + 4)
  }
  c.textAlign = 'center'
  const tstep = dur > 40 ? 10 : dur > 16 ? 5 : 2
  for (let t = 0; t <= dur + 1e-6; t += tstep) {
    const px = L + (t / dur) * (R - L)
    c.fillStyle = 'rgba(236, 229, 216, .55)'
    c.fillText(`${t}${t + tstep > dur ? (ru ? ' с' : ' s') : ''}`, px, B + 18)
  }
  c.textAlign = 'left'

  // stacked areas
  const lower = new Array(steps + 1).fill(0)
  for (let k = 0; k < n; k++) {
    const upper = lower.map((v, s) => v + cum[k][s])
    c.beginPath()
    c.moveTo(X(0), Y(upper[0]))
    for (let s = 1; s <= steps; s++) c.lineTo(X(s), Y(upper[s]))
    for (let s = steps; s >= 0; s--) c.lineTo(X(s), Y(lower[s]))
    c.closePath()
    const g = c.createLinearGradient(0, T, 0, B)
    g.addColorStop(0, `${colors[k]}d0`); g.addColorStop(1, `${colors[k]}55`)
    c.fillStyle = g
    c.fill()
    c.beginPath()
    c.moveTo(X(0), Y(upper[0]))
    for (let s = 1; s <= steps; s++) c.lineTo(X(s), Y(upper[s]))
    c.strokeStyle = colors[k]
    c.lineWidth = 1.6
    c.stroke()
    for (let s = 0; s <= steps; s++) lower[s] = upper[s]
  }
  // the members' portraits at the end of their bands (where a band is tall enough)
  const faces = await Promise.all(input.members.map(({ m }) => img(imgUrl('s', m.key))))
  let below = 0
  for (let k = 0; k < n; k++) {
    const a = Y(below), b = Y(below + cum[k][steps])
    below += cum[k][steps]
    if (a - b < 16) continue
    const cy = (a + b) / 2, cx = R + 22
    c.save()
    c.beginPath(); c.arc(cx, cy, 15, 0, Math.PI * 2)
    c.fillStyle = '#1c1740'; c.fill()
    c.strokeStyle = colors[k]; c.lineWidth = 1.6; c.stroke()
    c.clip()
    if (faces[k]) c.drawImage(faces[k]!, cx - 17, cy - 21, 34, 34)
    c.restore()
  }
}

function qrPanel(c: Ctx, input: CardInput, x: number, y: number, w: number, h: number) {
  const ru = input.lang === 'ru'
  panel(c, x, y, w, h)
  const mods = qrOf(input.link!)
  const n = mods.length, quiet = 4
  const size = h - 24
  const unit = size / (n + quiet * 2)
  const qx = x + 12, qy = y + 12
  rr(c, qx, qy, size, size, 10)
  c.fillStyle = PARCH_HI
  c.fill()
  // the mark's place in the middle: modules under it are left out (error correction Q restores them)
  const hole = Math.round(n * 0.22) | 1
  const h0 = (n - hole) / 2
  c.fillStyle = NIGHT
  for (let r = 0; r < n; r++)
    for (let col = 0; col < n; col++) {
      if (!mods[r][col]) continue
      if (r >= h0 - 0.5 && r < h0 + hole - 0.5 && col >= h0 - 0.5 && col < h0 + hole - 0.5) continue
      c.fillRect(qx + (quiet + col) * unit, qy + (quiet + r) * unit, unit + 0.4, unit + 0.4)
    }
  const cx = qx + size / 2, cy = qy + size / 2, rad = (hole * unit) / 2
  c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2)
  c.fillStyle = '#1c1740'; c.fill()
  c.strokeStyle = GOLD; c.lineWidth = 1.5; c.stroke()
  mark(c, cx - rad * 0.86, cy - rad * 0.84, rad * 1.72)

  const tx = qx + size + 22, tw = x + w - tx - 18
  c.font = `700 21px ${DISPLAY}`
  c.fillStyle = GOLD_HI
  const title = wrap(c, ru ? 'Открыть в калькуляторе' : 'Open in the calculator', tw, 2)
  title.forEach((l, i) => c.fillText(l, tx, y + 42 + i * 25))
  let ly = y + 42 + title.length * 25 + 2
  c.font = `400 14px ${TEXT}`
  c.fillStyle = 'rgba(236, 229, 216, .8)'
  for (const l of wrap(c, ru ? 'Отряд с этой ротацией и статами' : 'This team with its rotation and stats', tw, 2)) { c.fillText(l, tx, ly); ly += 19 }
  const url = input.link!.replace(/^https?:\/\//, '')
  const cut = url.indexOf('#')
  c.font = `500 13px ${TEXT}`
  c.fillStyle = GOLD
  const parts = cut > 0 && c.measureText(url).width > tw ? [url.slice(0, cut), url.slice(cut)] : [url]
  ly = y + h - 18 - (parts.length - 1) * 17
  for (const p of parts) { c.fillText(fit(c, p, tw), tx, ly); ly += 17 }
}

/** a move without a game icon of its own on the site: a jump as an arrow, anything else a dot (a dash takes the game's
 * sprint icon, img/ui/Sprint: the sprint talent icon without its grey disc, Max 6 Dec 2026) */
function moveGlyph(c: Ctx, label: string, x: number, y: number) {
  c.save()
  c.strokeStyle = GOLD_HI
  c.lineWidth = 2.2
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.beginPath()
  if (/jump|прыж/.test(label)) { c.moveTo(x, y + 8); c.lineTo(x, y - 8); c.moveTo(x - 6, y - 2); c.lineTo(x, y - 8); c.lineTo(x + 6, y - 2) }
  else { c.arc(x, y, 2.5, 0, Math.PI * 2) }
  c.stroke()
  c.restore()
}
const isDash = (a: string) => a.replace(/[:[].*$/, '') === 'dash'

const ROW_H = 76, CELL_GAP = 6, FACE = 46, COMBO_PAD = 4
async function rotationPanel(c: Ctx | null, input: CardInput, x: number, y: number, w: number, colors: string[]): Promise<number> {
  const { lang } = input
  const segs = rotationSegments(input.actions, lang)
  const meas = c ?? (document.createElement('canvas').getContext('2d') as Ctx)
  meas.font = `600 12px ${TEXT}`
  const cellW = (label: string) => Math.max(44, Math.ceil(meas.measureText(label).width) + 10)
  // lay out: a portrait, its cells; a member's run that does not fit the line goes on the next one (and only a run
  // longer than a whole line is split)
  const left = x + 20, right = x + w - 20
  type Placed = { kind: 'face'; seg: number; member: number; x: number; line: number } | { kind: 'cell'; seg: number; member: number; cell: Cell; x: number; w: number; line: number }
    | { kind: 'combo'; seg: number; member: number; n: number; x: number; w: number; line: number } | { kind: 'sep'; x: number; line: number }
  const itemW = (it: Cell | Combo) => ('combo' in it ? it.combo.reduce((a, cl) => a + cellW(cl.label) + CELL_GAP, 0) - CELL_GAP + 2 * COMBO_PAD + 18 : cellW(it.label))
  const placed: Placed[] = []
  let cx = left, line = 0
  segs.forEach((s, si) => {
    const need = FACE + 10 + s.cells.reduce((a, cl) => a + itemW(cl) + CELL_GAP, 0)
    if (si > 0) {
      // (a member's run that fits a line of its own is not split between two)
      if (cx + 22 + (need <= right - left ? need : FACE + 10 + itemW(s.cells[0])) > right) { line++; cx = left }
      else { placed.push({ kind: 'sep', x: cx + 4, line }); cx += 22 }
    }
    placed.push({ kind: 'face', seg: si, member: s.member, x: cx, line })
    cx += FACE + 10
    for (const it of s.cells) {
      const iw = itemW(it)
      if (cx + iw > right) { line++; cx = left + FACE + 10 }
      if ('combo' in it) {
        placed.push({ kind: 'combo', seg: si, member: s.member, n: it.n, x: cx, w: iw, line })
        let gx = cx + COMBO_PAD
        for (const cl of it.combo) { const cw = cellW(cl.label); placed.push({ kind: 'cell', seg: si, member: s.member, cell: cl, x: gx, w: cw, line }); gx += cw + CELL_GAP }
      } else placed.push({ kind: 'cell', seg: si, member: s.member, cell: it, x: cx, w: iw, line })
      cx += iw + CELL_GAP
    }
  })
  const lines = line + 1
  const h = 54 + lines * ROW_H + 6
  if (!c) return h
  panel(c, x, y, w, h, lang === 'ru' ? 'Ротация' : 'Rotation')
  const ims = await Promise.all(input.members.map(async ({ m }) => {
    const ch = getCharacter(m.key)
    const [side, strip, auto] = await Promise.all([img(imgUrl('s', m.key)), img(imgUrl('t', m.key)), img(imgUrl('ui', ch.weaponType ?? 'sword'))])
    return { side, strip, auto }
  }))
  const sprint = await img(imgUrl('ui', 'Sprint'))
  // each member's run tinted in their colour (the chart's and the rows'), so the eye groups it (Max, 6 Dec 2026)
  const runs = new Map<string, { member: number; line: number; a: number; b: number }>()
  for (const p of placed) {
    if (p.kind === 'sep') continue
    const k = `${p.seg}:${p.line}`, w0 = p.kind === 'face' ? FACE : p.w
    const r = runs.get(k)
    if (r) { r.a = Math.min(r.a, p.x); r.b = Math.max(r.b, p.x + w0) } else runs.set(k, { member: p.member, line: p.line, a: p.x, b: p.x + w0 })
  }
  for (const r of runs.values()) {
    const top = y + 50 + r.line * ROW_H
    rr(c, r.a - 6, top - 6, r.b - r.a + 12, 70, 29)
    c.fillStyle = `${colors[r.member]}1f`
    c.fill()
    c.strokeStyle = `${colors[r.member]}70`
    c.lineWidth = 1
    c.stroke()
  }
  for (const p of placed) {
    const top = y + 50 + p.line * ROW_H
    if (p.kind === 'sep') {
      c.strokeStyle = 'rgba(211, 188, 142, .45)'; c.lineWidth = 1.5
      c.beginPath(); c.moveTo(p.x + 4, top + 16); c.lineTo(p.x + 10, top + 23); c.lineTo(p.x + 4, top + 30); c.stroke()
      continue
    }
    if (p.kind === 'combo') {
      // the repeated combo: a frame in the member's colour round its cells, the count after them
      rr(c, p.x, top - 1, p.w, 60, 22)
      c.fillStyle = 'rgba(10, 8, 24, .35)'; c.fill()
      c.strokeStyle = `${colors[p.member]}99`; c.lineWidth = 1; c.setLineDash([4, 3]); c.stroke(); c.setLineDash([])
      c.font = `700 15px ${DISPLAY}`
      c.fillStyle = GOLD_HI
      c.textAlign = 'center'
      c.fillText(`×${p.n}`, p.x + p.w - 14, top + 25)
      c.textAlign = 'left'
      continue
    }
    if (p.kind === 'face') {
      const fx = p.x + FACE / 2, fy = top + 23
      c.save()
      c.beginPath(); c.arc(fx, fy, FACE / 2, 0, Math.PI * 2)
      const g = c.createRadialGradient(fx, fy - 8, 0, fx, fy, FACE / 2)
      g.addColorStop(0, '#3a3166'); g.addColorStop(1, '#1c1740')
      c.fillStyle = g; c.fill()
      c.clip()
      const side = ims[p.member]?.side
      if (side) c.drawImage(side, fx - FACE * 0.56, fy - FACE * 0.72, FACE * 1.12, FACE * 1.12)
      c.restore()
      c.beginPath(); c.arc(fx, fy, FACE / 2, 0, Math.PI * 2)
      c.strokeStyle = colors[p.member]; c.lineWidth = 2; c.stroke()
      continue
    }
    const { cell } = p
    const bx = p.x + p.w / 2, by = top + 20
    const im = ims[p.member]
    const ring = colors[p.member]
    if (cell.kind === 'skill' || cell.kind === 'burst') badge(c, bx, by, 38, im?.strip ?? null, TALENT_CELLS.indexOf(cell.kind), 11, ring)
    else if (cell.kind === 'auto') badge(c, bx, by, 38, im?.auto ?? null, undefined, 11, ring)
    else if (cell.dash) badge(c, bx, by, 38, sprint, undefined, 11, ring)
    else {
      c.beginPath(); c.arc(bx, by, 19, 0, Math.PI * 2)
      c.fillStyle = 'rgba(28, 23, 64, .8)'; c.fill()
      c.strokeStyle = ring; c.lineWidth = 1.4; c.stroke()
      moveGlyph(c, cell.label, bx, by)
    }
    if (cell.n > 1) {
      const t = `×${cell.n}`
      c.font = `700 12px ${TEXT}`
      const tw = c.measureText(t).width + 8
      rr(c, bx + 10, by - 24, tw, 17, 8.5)
      c.fillStyle = GOLD_HI; c.fill()
      c.fillStyle = NIGHT
      c.fillText(t, bx + 14, by - 11)
    }
    c.font = `600 12px ${TEXT}`
    c.textAlign = 'center'
    c.fillStyle = mix(colors[p.member], '#ffffff', 0.55)
    c.fillText(cell.label, bx, by + 36)
    c.textAlign = 'left'
  }
  return h
}

/** the card on a canvas, `scale` device pixels per unit (2: sharp on phones) */
export async function renderCard(input: CardInput, scale = 2): Promise<HTMLCanvasElement> {
  await fontsReady(input.lang)
  const { lang } = input
  const ru = lang === 'ru'
  const colors = memberColors(input.members.map(({ m }) => getCharacter(m.key).element))
  const top = PAD + 136
  const rowH = 120, gap = 12
  const midH = 4 * rowH + 3 * gap
  const rotY = top + midH + 20
  const rotH = await rotationPanel(null, input, PAD, rotY, W - 2 * PAD, colors)
  const H = rotY + rotH + PAD + 4
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const c = canvas.getContext('2d')!
  c.scale(scale, scale)
  c.textBaseline = 'alphabetic'
  background(c, H)

  // the head: damage per rotation, DPS, the rotation's length; the site's name and the team on the right
  const hx = PAD + 6, base = PAD + 64
  c.save()
  c.shadowColor = 'rgba(243, 223, 174, .35)'
  c.shadowBlur = 22
  c.font = `700 64px ${DISPLAY}`
  c.fillStyle = GOLD_HI
  const big = fmtShort(input.total, lang)
  c.fillText(big, hx, base)
  const bigW = c.measureText(big).width
  c.restore()
  c.font = `400 16px ${TEXT}`
  c.fillStyle = 'rgba(236, 229, 216, .75)'
  const bigLabel = input.once ? (ru ? 'урон нюка' : 'nuke damage') : ru ? 'урон за ротацию' : 'damage per rotation'
  c.fillText(bigLabel, hx + 2, base + 30)
  let bx = hx + Math.max(bigW, c.measureText(bigLabel).width)
  const stat = (value: string, label: string) => {
    bx += 34
    c.strokeStyle = 'rgba(211, 188, 142, .35)'; c.lineWidth = 1
    c.beginPath(); c.moveTo(bx + 0.5, base - 44); c.lineTo(bx + 0.5, base + 32); c.stroke()
    bx += 34
    c.font = `700 42px ${DISPLAY}`
    c.fillStyle = PARCH_HI
    c.fillText(value, bx, base)
    const vw = c.measureText(value).width
    c.font = `400 16px ${TEXT}`
    c.fillStyle = 'rgba(236, 229, 216, .75)'
    c.fillText(label, bx + 1, base + 30)
    bx += Math.max(vw, c.measureText(label).width)
  }
  // (a nuke: its window instead of a DPS, which would not compare with looped rotations)
  if (!input.once) stat(Math.round(input.dps).toLocaleString(ru ? 'ru-RU' : 'en-US'), 'DPS')
  stat(`${input.seconds.toLocaleString(ru ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 })} ${ru ? 'с' : 's'}`, input.once ? (ru ? 'с начала боя' : 'from the start') : ru ? 'длина ротации' : 'rotation length')
  const wmW = wordmark(c, W - PAD - 6, PAD + 46, 46)
  c.font = `500 15px ${TEXT}`
  c.fillStyle = 'rgba(236, 229, 216, .8)'
  c.textAlign = 'right'
  c.fillText(fit(c, input.title, Math.max(wmW, W - PAD - 6 - bx - 40)), W - PAD - 6, base + 30)
  c.textAlign = 'left'

  divider(c, PAD, W - PAD, top - 20)

  // members on the left; the chart and the QR code on the right
  const leftW = 868, rx = PAD + leftW + 16, rw = W - PAD - rx
  for (let i = 0; i < input.members.length; i++) await memberRow(c, input, i, PAD, top + i * (rowH + gap), leftW, rowH, colors[i])
  const qrH = input.link ? 180 : 0
  await chart(c, input, rx, top, rw, midH - (qrH ? qrH + gap : 0), colors)
  if (input.link) qrPanel(c, input, rx, top + midH - qrH, rw, qrH)

  await rotationPanel(c, input, PAD, rotY, W - 2 * PAD, colors)
  return canvas
}

export const cardBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'))
