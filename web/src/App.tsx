import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import type { Lang, MemberInput } from './core/engine/types'
import { getCharacter } from './core/engine/registry'
import { optimiseTeam } from './core/engine/optimize'
import { PRESETS, presetFor, presetRotations } from './core/presets'
import { recFor } from './core/recs'
import { calculate, condRows, condValue, type CalcResult } from './app/calc'
import { decodeState, defaultMember, encodeState, type AppState, type TeamState } from './app/state'
import { resolveShort, shorten, shortIdOf, shortUrl } from './app/shortLink'
import { ShareDialog } from './app/ShareDialog'
import type { CardInput } from './app/shareCard'
import { defaultActions, type GcsimAction } from './core/gcsim/config'
import { parseScript } from './core/presets/edit'
import { formsOf } from './core/gcsim/forms'
import { actLabel } from './app/RotationEditor'
import { addMember, removeMember, replaceMember } from './app/rosterActions'
import { SimProgressBar, type SimProgress } from './app/simProgress'
import { parseGood, type ImportedChar } from './app/importGood'
import { ENEMIES, enemyByKey, enemyWith, openWorldHp } from './app/enemies'
const SHOW_ENEMY_PICK = false
const ELE_NAME: Record<string, Record<'en' | 'ru', string>> = { pyro: { en: 'Pyro', ru: 'пиро' }, hydro: { en: 'Hydro', ru: 'гидро' }, electro: { en: 'Electro', ru: 'электро' }, cryo: { en: 'Cryo', ru: 'крио' }, anemo: { en: 'Anemo', ru: 'анемо' }, geo: { en: 'Geo', ru: 'гео' }, dendro: { en: 'Dendro', ru: 'дендро' }, physical: { en: 'Physical', ru: 'физ.' } }
import { fmtInt, fmtSecs, fmtShort, tr } from './app/i18n'
import { Picker } from './app/Picker'
import { MemberCard, CondControl, closeUptimeMenus } from './app/MemberCard'
import { TrendChart, type Series } from './app/TrendChart'
import { RotationTimeline } from './app/RotationTimeline'
import { GcsimPanel } from './app/GcsimPanel'
import { ownList, rankWeapons, rankWeaponsGcsim, setRunAverages, setRunRotation, toCtx } from './app/calc'
import { unsupported } from './core/gcsim/config'
import { Delta, imgUrl } from './app/icons'
import { Constellation, Divider, BrandHome } from './app/Brand'
import { SiteFooter } from './app/SiteFooter'
import { IconSelect } from './app/IconSelect'
import { MainNav, savedLang, ScopeStub } from './app/MainNav'
import { Analytics } from './app/Analytics'
import { useStickyBoth } from './app/sticky'
import { useNarrow } from './app/narrow'
import { useLibrary } from './app/useLibrary'
import { matchSaved, mergeTeams, removeTeam, saveTeam, useSavedTeams, type SavedTeam } from './app/savedTeams'
import { mergeTags } from './app/artTags'
import { TeamPicker } from './app/TeamPicker'
import { GCSIM_SUFFIX, presetName } from './app/presetInfo'
import { consGaps } from './core/presets/consGaps'
import { consGapAltLabel, consGapText, rotationLabel } from './app/consGapText'
import { planFromText } from './app/ImportWizard'
import { applyImport, siteKey } from './core/library/good'
import { ascensionFor } from './core/stats'
import { akashaToGood, readAkasha } from './core/library/akasha'
import { buildToMember } from './core/library/build'
import { loadMeta, saveMeta } from './core/library/store'
import { fromTeam, saveAlchemy } from './app/alchemy'
import { useBackdropClose } from './app/backdrop'
import { MiniBar } from './app/MiniBar'
import { PartyStrip, ResultBar } from './app/PartyStrip'
import { TimelinePortrait } from './app/TimelinePortrait'
import { OptimizerDialog } from './app/OptimizerDialog'
import { answerTour, readTour, RESTART_EVENT, TOUR_FRESH } from './app/tourState'
import { TourAsk } from './app/Tour'

const ELE_COLOR: Record<string, string> = {
  pyro: '#d9573f', hydro: '#2f7fc4', electro: '#8b5bd0', cryo: '#4fa9c2', anemo: '#2f9e80', geo: '#c28a1e', dendro: '#6f9a24', physical: '#7a8396',
}
const POOL_COLORS = ['#3b4255', '#c28a1e', '#2f7fc4', '#8b5bd0', '#2f9e80', '#d9573f']

function presetTeam(id: string, lang: Lang): TeamState {
  const p = PRESETS.find((x) => x.id === id)!
  const t = p.team()
  // a preset's slots open in the Stats mode, on the KQM standard until edited (spec §2.5); old links keep their mode
  const members = t.members.map((m) => (m.mode || m.artifacts.real ? m : { ...m, mode: 'screen' as const, screenLocked: false }))
  // (the preset's id: another preset may have the same members, core/presets presetFor)
  return { name: p.name[lang], members, conds: t.conds, enemy: t.enemy, preset: p.id }
}

/** the page was opened with a team in the link (or one kept this session): no first-visit question then */
const OPENED_WITH_TEAM = (location.hash.length > 1 && !location.hash.startsWith('#/')) || !!sessionStorage.getItem('calcHash')
/** a short link (#p/<id>): the team comes from the site's Worker once the page is up */
const SHORT_AT_OPEN = shortIdOf(location.hash)

function initialState(): AppState {
  const kept = sessionStorage.getItem('calcHash') ?? ''
  const hash = location.hash.length > 1 && !location.hash.startsWith('#/') && !SHORT_AT_OPEN ? location.hash : kept
  const fromUrl = hash ? decodeState(hash) : null
  // the team kept this session comes back in the language chosen since (on another section); a shared link keeps its own
  const own = !!kept && hash.replace(/^#/, '') === kept.replace(/^#/, '')
  const lang: Lang = (own ? undefined : fromUrl?.lang) ?? savedLang()
  // the first visit opens Mavuika's Natlan team, a gcsim timeline (Max, 2026-12-03)
  return { lang, team: fromUrl?.team ?? presetTeam('mavuika-natlan', lang), pool: fromUrl?.pool ?? [] }
}

type Tab = 'dmg' | 'base' | 'dps'

export default function App() {
  const [state, setState] = useState<AppState>(initialState)
  const [picking, setPicking] = useState<number | null>(null)
  // the build finder open for this member
  const [optimizing, setOptimizing] = useState<number | null>(null)
  const [tab, setTab] = useState<Tab>('dmg')
  const [busy, setBusy] = useState(false)
  const [sharing, setSharing] = useState(false)
  // a short link being read (the address keeps it until the team is in), or the error when it could not be
  const [shortOpen, setShortOpen] = useState<'loading' | 'missing' | 'offline' | null>(SHORT_AT_OPEN ? 'loading' : null)
  // secondary sections (hit lists, damage sources) stay closed until asked for; the choice is remembered
  const [detail, setDetail] = useState(() => localStorage.getItem('detail') === '1')
  const [descOpen, setDescOpen] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const { lang, team, pool } = state
  const narrow = useNarrow()
  // Lumine / Aether was switched (app/icons.tsx): draw the portraits again
  const [, setLook] = useState(0)
  useEffect(() => {
    const on = () => setLook((n) => n + 1)
    window.addEventListener('traveler-look', on)
    return () => window.removeEventListener('traveler-look', on)
  }, [])

  useEffect(() => {
    if (!SHORT_AT_OPEN) return
    resolveShort(SHORT_AT_OPEN)
      .then((encoded) => {
        const s = decodeState(encoded)
        if (!s?.team) throw new Error('none')
        setState((cur) => ({ lang: s.lang ?? cur.lang, team: s.team!, pool: s.pool ?? [] }))
        setShortOpen(null)
      })
      .catch((e) => {
        const missing = (e as Error).message === 'none'
        setShortOpen(missing ? 'missing' : 'offline')
        // (the notice for a link with no team goes after a while; an offline one stays, as does its address, for a reload)
        if (missing) setTimeout(() => setShortOpen(null), 10000)
      })
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
    // (a short link stays in the address until its team has come)
    if (shortOpen === 'loading' || shortOpen === 'offline') return
    const h = encodeState(state)
    history.replaceState(null, '', `#${h}`)
    // (the other sections link back to this team and read the language)
    sessionStorage.setItem('calcHash', h)
    localStorage.setItem('lang', lang)
  }, [state, lang, shortOpen])

  // uptime menus are overlays: a click elsewhere, Esc or scrolling closes them
  useEffect(() => {
    const down = (e: PointerEvent) => closeUptimeMenus(e.target)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closeUptimeMenus() }
    const scroll = () => closeUptimeMenus()
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', scroll)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', scroll) }
  }, [])

  const setTeam = useCallback((t: TeamState) => setState((s) => ({ ...s, team: t })), [])
  // the tour started over (Help in the footer, here or on another section): an empty team has no cards, results or
  // rotation to show, so the first-visit team comes in; a team with members stays as it is
  useEffect(() => {
    const fresh = () => {
      sessionStorage.removeItem(TOUR_FRESH)
      setState((s) => (s.team.members.length ? s : { ...s, team: presetTeam('mavuika-natlan', s.lang) }))
    }
    if (sessionStorage.getItem(TOUR_FRESH)) fresh()
    addEventListener(RESTART_EVENT, fresh)
    return () => removeEventListener(RESTART_EVENT, fresh)
  }, [])
  // the library (Allogenes): a build sent from its page joins the team (in place of the same character, else of the
  // last slot when the team is full)
  const { lib, save: saveLib } = useLibrary()
  // first visit (no team in the link, none this session, never answered): any character, or my own? (spec §4.4)
  // Before it, whether to show the interface tour (app/Tour.tsx, Max 5 Dec 2026); a click outside either leaves it for
  // the next visit
  const [askFirst, setAskFirst] = useState(false)
  const [askTour, setAskTour] = useState(false)
  useEffect(() => {
    if (OPENED_WITH_TEAM || sessionStorage.getItem('firstAsked')) return
    loadMeta().then((m) => {
      if (m.settings.firstVisitDone) return
      if (!readTour().asked && !sessionStorage.getItem('tourAsked')) setAskTour(true)
      setAskFirst(true)
    }, () => {})
  }, [])
  // a click outside the first-visit question closes it for this session without an answer: it comes back next time
  const firstBackdrop = useBackdropClose(() => { setAskFirst(false); sessionStorage.setItem('firstAsked', '1') })
  const answerFirst = (mine: boolean) => {
    setAskFirst(false)
    sessionStorage.setItem('firstAsked', '1')
    loadMeta().then((m) => saveMeta({ settings: { ...m.settings, firstVisitDone: true, slotDefault: mine ? 'mine' : 'general' } }), () => {})
    if (mine) {
      // own builds ("As in the game") fill the team; an empty library leads to its import
      const ingame = (lib?.builds ?? []).filter((b) => b.ingame)
      if (!lib || !ingame.length) { location.hash = '#/library'; return }
      const members = ingame.slice(0, 4).map((b): MemberInput | null => { const s = buildToMember(b, lib, defaultMember(b.charKey).weapon); return s && { ...s.member, buildId: b.id, buildRev: b.rev } }).filter((m): m is MemberInput => !!m)
      if (members.length) setTeam({ ...team, name: '', members, conds: {}, gcsimActions: undefined, script: undefined, gcsimFor: undefined, windows: undefined })
    }
  }
  useEffect(() => {
    const id = sessionStorage.getItem('addBuild')
    if (!id || !lib) return
    sessionStorage.removeItem('addBuild')
    const b = lib.builds.find((x) => x.id === id)
    const slot = b && buildToMember(b, lib, defaultMember(b.charKey).weapon)
    if (!slot) return
    const member = { ...slot.member, buildId: b!.id, buildRev: b!.rev }
    setState((s) => {
      const ms = [...s.team.members]
      const same = ms.findIndex((m) => m.key === member.key)
      if (same >= 0) ms[same] = member
      else if (ms.length < 4) ms.push(member)
      else ms[3] = member
      return { ...s, team: { ...s.team, name: '', members: ms } }
    })
  }, [lib])
  // Allogenes asked for the build finder ("Find a build" on a build or a team): open it once the member is in the team
  useEffect(() => {
    const want = sessionStorage.getItem('optimize')
    if (!want || !lib) return
    const i = want === '#0' ? 0 : team.members.findIndex((m) => m.key === want)
    if (i < 0 || !team.members[i]) return
    sessionStorage.removeItem('optimize')
    setOptimizing(i)
  }, [lib, team.members])
  // bumped when a gcsim run stores this team's condition averages (they become the defaults)
  const [runTick, setRunTick] = useState(0)
  // a simulation run in the rotation panel: its bar shows on the results too, which stay dimmed until the new ones come
  const [simProgress, setSimProgress] = useState<SimProgress | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const resultsRef = useRef<HTMLElement>(null)
  useStickyBoth(resultsRef)
  // phones: one member's card at a time (the party strip switches), and whether the results are on the screen
  const [active, setActive] = useState(0)
  const partyRef = useRef<HTMLDivElement>(null)
  const [resultsSeen, setResultsSeen] = useState(false)
  // (the portrait timeline has its own reading panel at the bottom edge: the result bar steps aside there too)
  const tlRef = useRef<HTMLDivElement>(null)
  const gcsimText = useRef('')
  const [imported, setImported] = useState<{ chars: ImportedChar[]; skipped: string[]; picked: number[]; error?: string } | null>(null)
  const importBackdrop = useBackdropClose(() => setImported(null))
  const res: CalcResult = useMemo(() => calculate(team, lang), [team, lang, runTick]) // eslint-disable-line react-hooks/exhaustive-deps
  const poolRes = useMemo(() => pool.map((p) => calculate(p, lang)), [pool, lang])
  const conds = useMemo(() => condRows(team, lang, res.rotation), [team, lang, res.rotation, runTick]) // eslint-disable-line react-hooks/exhaustive-deps

  const setMember = (i: number, m: MemberInput) => setTeam({ ...team, members: team.members.map((x, j) => (j === i ? m : x)) })
  // the rotation as the panel shows it (the team's own list or script, else its preset's), carried over to the changed
  // team (Max, 9 Dec 2026: replacing a character must not wipe it); a team that fits a preset takes the preset's
  const carry = (members: MemberInput[], change: (acts: GcsimAction[]) => GcsimAction[]): Partial<TeamState> => {
    const keys = team.members.map((m) => m.key)
    const parse = (sc?: string) => { if (!sc) return undefined; try { return parseScript(sc, keys) } catch { return undefined } }
    const was = team.gcsimFor === keys.join('|') ? parse(team.script) ?? team.gcsimActions : parse(res.preset?.script)
    if (!was || !members.length || presetFor(members.map((m) => m.key), undefined, members.map((m) => m.constellation))) return {}
    return { gcsimActions: change(was), gcsimFor: members.map((m) => m.key).join('|'), script: undefined }
  }
  const pick = (key: string) => {
    if (picking === null) return
    const members = [...team.members]
    const at = picking
    if (at < members.length) members[at] = defaultMember(key)
    else members.push(defaultMember(key))
    const kept = at < team.members.length
      ? (team.members[at].key === key ? {} : carry(members, (acts) => replaceMember(acts, at, key)))
      : carry(members, (acts) => addMember(acts, at, key))
    setTeam({ ...team, members, name: '', ...kept })
    setPicking(null)
  }
  const remove = (i: number) => {
    const members = team.members.filter((_, j) => j !== i)
    setTeam({ ...team, members, ...carry(members, (acts) => removeMember(acts, i)) })
  }
  const onCond = (key: string, v: number | boolean) => setTeam({ ...team, conds: { ...team.conds, [key]: v } })

  const optimise = () => {
    if (!res.rotation) return
    setBusy(true)
    setTimeout(() => {
      const ctx = { members: team.members, active: res.rotation!.active, conds: team.conds, enemy: team.enemy }
      // (members with their own imported artifacts keep them)
      const specs = team.members.map((m, i) => {
        const r = recFor(m.key)
        return { member: i, keys: r.subs, fixed: r.fixed, circlets: ['critRate_', 'critDMG_'] }
      }).filter((sp) => !team.members[sp.member].artifacts.real)
      const out = optimiseTeam(ctx, res.rotation!, specs)
      setTeam({ ...team, members: out.members })
      setBusy(false)
    }, 30)
  }

  // teams the player saved on this device (the team menu), and the name being typed for one
  const saved = useSavedTeams()
  const savedNow = matchSaved(saved, team)
  const [naming, setNaming] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const autoName = () => team.members.map((m) => getCharacter(m.key).name[lang]).join(' / ')
  const commitSave = () => {
    const name = (naming ?? '').trim() || autoName()
    const e = saveTeam(name, team)
    setTeam({ ...team, name: e.name })
    setNaming(null)
    setJustSaved(true)
    setTimeout(() => setJustSaved(false), 1800)
  }
  // the team picker (app/TeamPicker.tsx, Max 8 Dec 2026: in place of the team menu)
  const [teamPick, setTeamPick] = useState(false)
  const closeTeamPick = useCallback(() => setTeamPick(false), [])
  const pickPreset = (id: string) => { setTeam(presetTeam(id, lang)); setTeamPick(false) }
  // members whose constellation the preset's rotation covers only in part, with another preset that covers it
  const gaps = useMemo(() => (res.preset && !ownList(team) ? consGaps(res.preset, team.members) : []), [res.preset, team])
  // the preset's rotations for its members' constellations (Mualani's C2 one): picked by them unless the player switched
  // (Max, 8 Dec 2026: a rotation that changes on its own must let the player switch back)
  const rots = useMemo(() => (res.preset && !ownList(team) ? presetRotations(team.members.map((m) => m.key), team.preset, team.members.map((m) => m.constellation)) : []), [res.preset, team])
  const pickSaved = (x: SavedTeam) => { setTeam(structuredClone(x.team)); setTeamPick(false) }
  const pickNew = () => { setTeam({ name: '', members: [], conds: {}, enemy: team.enemy }); setTeamPick(false) }
  // a KQM guide's team no preset has: its members on the KQM standard, the rotation from the panel's simulation
  const pickCustom = (keys: string[]) => { setTeam({ name: '', members: keys.map((k) => defaultMember(k)), conds: {}, enemy: team.enemy }); setTeamPick(false) }
  const teamLabel = savedNow ? savedNow.name : res.preset && !team.gcsimActions ? presetName(res.preset, lang)
    : !team.members.length ? tr(lang, 'makeOwn') : team.name.replace(GCSIM_SUFFIX, '') || autoName()

  const addToPool = () => setState((s) => ({ ...s, pool: [...s.pool, structuredClone({ ...team, name: '' })] }))
  const poolName = (p: TeamState, i: number) => p.name || `#${i + 1} ${p.members.map((m) => getCharacter(m.key).name[lang]).join(' / ')}`

  // this team's short link (…/#p/FrE654iK) from the site's Worker, made once per state; without it, the full link
  const linkFor = useRef<{ enc: string; p: Promise<{ url: string; short: boolean }> } | null>(null)
  const teamLink = () => {
    const enc = encodeState(state)
    if (linkFor.current?.enc !== enc) {
      const p = shorten(enc).then((id) => ({ url: shortUrl(id), short: true }), () => { linkFor.current = null; return { url: location.href, short: false } })
      linkFor.current = { enc, p }
    }
    return linkFor.current.p
  }
  // the rotation the results come from, as actions for the picture: a preset's own script (the page shows the preset's
  // rotation: app/calc.ts rotationOf), else the rotation panel's list (the team's gcsim run)
  const cardActions = (): GcsimAction[] => {
    const keys = team.members.map((m) => m.key)
    const own = team.gcsimFor === teamSig
    const tryParse = (sc?: string) => { if (!sc) return undefined; try { return parseScript(sc, keys) } catch { return undefined } }
    const fromPreset = res.preset && !ownList(team) && (team.enemy.count ?? 1) <= 1 ? tryParse(res.preset.script) : undefined
    return fromPreset ?? (own ? tryParse(team.script) ?? team.gcsimActions : undefined) ?? tryParse(res.preset?.script) ?? defaultActions(toCtx(team))
  }
  // each action named as the rotation editor names it: the form it takes (Flins's short Burst, a bow's charge level)
  const cardLabels = (acts: GcsimAction[]) => {
    const keys = team.members.map((m) => m.key)
    const forms = formsOf(acts, keys, team.members.map((m) => m.constellation))
    // (an action the editor has no name for, as gcsim's `charge:3`, is named by the card itself)
    // (gcsim's `charge:3`: the card names the move and counts it three times itself)
    const one = (a: string) => (/^attack(?![a-z_])/.test(a) ? a : a.replace(/:\d+$/, ''))
    return acts.map((x, i) => { const l = forms[i]?.short?.[lang] ?? actLabel(one(x.a), lang, keys[x.member]); return { ...x, label: l === one(x.a) ? undefined : l } })
  }
  const cardOf = (link?: string): CardInput => {
    const sim = res.sim!, rot = res.rotation!, n = rot.rotations
    return {
      // (a preset's name in the language now shown: the team keeps the one it was picked in)
      lang, title: (res.preset && Object.values(res.preset.name).includes(team.name) ? res.preset.name[lang] : team.name || autoName()).replace(GCSIM_SUFFIX, ''),
      total: sim.total / n, dps: sim.dps, seconds: rot.duration / n, rotations: n, duration: rot.duration, ...(rot.once ? { once: true } : {}),
      members: team.members.map((m, i) => ({ m, stats: res.stats[i] ?? {}, dmg: sim.byMember[i] / n, share: sim.total > 0 ? sim.byMember[i] / sim.total : 0 })),
      events: sim.events.map((e) => ({ t: e.t, member: e.member, dmg: e.dmg })),
      actions: cardLabels(cardActions().filter((x) => x.member < team.members.length)),
      link,
    }
  }
  const cardFile = `nukvah-${team.members.map((m) => m.key).join('-') || 'team'}.png`

  const series: Series[] = useMemo(() => {
    const pick = (r: CalcResult) => (tab === 'dmg' ? r.series?.dmg : tab === 'base' ? r.series?.base : r.series?.dps)
    const out: Series[] = []
    if (res.series) out.push({ name: tr(lang, 'current'), color: POOL_COLORS[0], t: res.series.t, y: pick(res)! })
    poolRes.forEach((r, i) => r.series && out.push({ name: poolName(pool[i], i), color: POOL_COLORS[(i + 1) % POOL_COLORS.length], t: r.series.t, y: pick(r)!, dashed: true }))
    return out
  }, [res, poolRes, pool, tab, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const teamConds = conds.filter((r) => r.owner === -1)
  const perRot = res.rotation?.rotations ?? 1

  const teamSig = team.members.map((m) => m.key).join('|')
  const act = Math.min(active, Math.max(0, team.members.length - 1))
  // phones: a member just added gets the card; a different team starts from its first member
  const lastKeys = useRef(team.members.map((m) => m.key))
  useEffect(() => {
    const now = team.members.map((m) => m.key)
    const was = lastKeys.current
    lastKeys.current = now
    if (now.length === was.length + 1 && was.every((k, i) => now[i] === k)) setActive(now.length - 1)
    else if (!now.some((k) => was.includes(k))) setActive(0)
  }, [teamSig]) // eslint-disable-line react-hooks/exhaustive-deps
  const hasTimeline = !!(res.rotation && res.sim)
  useEffect(() => {
    const els = [resultsRef.current, tlRef.current].filter((x): x is HTMLElement => !!x)
    if (!els.length || !narrow) { setResultsSeen(false); return }
    const seen = new Map<Element, boolean>()
    const io = new IntersectionObserver((es) => { for (const e of es) seen.set(e.target, e.isIntersecting); setResultsSeen([...seen.values()].some(Boolean)) }, { rootMargin: '0px 0px -40px 0px' })
    for (const el of els) io.observe(el)
    return () => io.disconnect()
  }, [narrow, hasTimeline])
  const shareOf = (i: number) => (res.sim && res.sim.total > 0 ? res.sim.byMember[i] / res.sim.total : null)
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <BrandHome sub={lang === 'ru' ? 'Калькулятор' : 'Calculator'} />
          <MainNav lang={lang} current="calc" />
        </div>
        <div className="top-actions">
          <ScopeStub lang={lang} />
          <div className="lang" role="group" aria-label="Language">
            {(['ru', 'en'] as const).map((l) => (
              <button key={l} className={l === lang ? 'on' : ''} onClick={() => setState((s) => ({ ...s, lang: l }))}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </header>
      <MiniBar lang={lang} current="calc" />
      <Divider />
      <div className="calc-bar">
        {/* Max, 2026-12-03: the rotation engine is still being built; the same dashed chip as on the Enemies page */}
        <p className={`wip-note calc-note ${noteOpen ? 'open' : ''}`} onClick={() => setNoteOpen(!noteOpen)}>{lang === 'ru' ? 'В работе: движок расчёта. Некоторые ротации могут считаться неточно или не иметь нужных действий.' : 'In progress: the damage engine. Some rotations may come out wrong or lack the actions they need.'}</p>
        <div className="top-actions calc-tools">
          <div className="preset-pick">
            <div className="isel">
              <button type="button" className="isel-btn team-pick-btn" aria-haspopup="dialog" aria-expanded={teamPick} aria-label={`${tr(lang, 'pickTeam')}: ${teamLabel}`} onClick={() => setTeamPick(true)}>
                {team.members.length
                  ? <span className="pool-faces">{team.members.map((m, i) => <img key={`${m.key}${i}`} src={imgUrl('s', m.key)} alt="" width={28} height={28} loading="lazy" />)}</span>
                  : <span className="pool-faces new-team" aria-hidden="true">+</span>}
                <span className="isel-text"><span className="isel-label">{teamLabel}</span></span>
                <span className="isel-caret" aria-hidden="true">▾</span>
              </button>
            </div>
          </div>
          {naming === null ? (
            <button className="ghost" disabled={!team.members.length} onClick={() => setNaming(savedNow?.name ?? (team.name.replace(GCSIM_SUFFIX, '') || autoName()))}>
              {justSaved ? tr(lang, 'teamSaved') : narrow ? (lang === 'ru' ? 'Сохранить' : 'Save') : tr(lang, 'saveTeam')}
            </button>
          ) : (
            <form className="team-name" onSubmit={(e) => { e.preventDefault(); commitSave() }}>
              <input type="text" autoFocus value={naming} maxLength={60} aria-label={tr(lang, 'teamName')} placeholder={autoName()}
                onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null) }} />
              <button type="submit">{tr(lang, 'save')}</button>
              <button type="button" className="ghost" onClick={() => setNaming(null)}>{tr(lang, 'cancel')}</button>
            </form>
          )}
          <button className={`ghost toggle ${detail ? 'on' : ''}`} aria-pressed={detail} title={tr(lang, 'detailHint')}
            onClick={() => { localStorage.setItem('detail', detail ? '0' : '1'); setDetail(!detail) }}>{tr(lang, 'detail')}</button>
          <button className="ghost" title={tr(lang, 'importHint')} onClick={() => fileRef.current?.click()}>{tr(lang, 'import')}</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = ''
            if (!f) return
            try {
              const text = await f.text()
              // an Akasha export (the Allogenes page's bookmarklet) reads as the GOOD file it becomes
              const r = parseGood(text.slice(0, 200).includes('nukvah-akasha') ? JSON.stringify(akashaToGood(readAkasha(text)).good) : text)
              setImported({ ...r, picked: r.chars.slice(0, 4).map((_, i) => i) })
              // the file goes into the library too (new and upgraded items, "As in the game" builds)
              if (lib) void saveLib(applyImport(lib, planFromText(lib, text)))
              // (the file's tags first: its teams carry their ids)
              const nk = (JSON.parse(text) as { nukvah?: { teams?: unknown[]; artTags?: unknown[] } }).nukvah
              void mergeTags(nk?.artTags).then((ids) => mergeTeams(nk?.teams, ids))
            }
            catch (err) { setImported({ chars: [], skipped: [], picked: [], error: (err as Error).message }) }
          }} />
          <button className="ghost share-btn" onClick={() => setSharing(true)}>{tr(lang, 'shareOpen')}</button>
        </div>
      </div>
      {imported && (
        <div className="import-dialog" role="dialog" aria-label={tr(lang, 'import')} {...importBackdrop}>
          <div className="import-box">
            <h3>{tr(lang, 'importTitle')}</h3>
            {imported.error ? <p className="warn">{tr(lang, 'importError')}: {imported.error}</p> : (
              <>
                <p className="hint-line">{tr(lang, 'importPick')}</p>
                <ul className="import-list">
                  {imported.chars.map((c, i) => {
                    const on = imported.picked.includes(i)
                    return (
                      <li key={i}>
                        <label className={on ? 'on' : ''}>
                          <input type="checkbox" checked={on} disabled={!on && imported.picked.length >= 4}
                            onChange={() => setImported({ ...imported, picked: on ? imported.picked.filter((x) => x !== i) : [...imported.picked, i] })} />
                          <img src={imgUrl('s', c.member.key)} alt="" width={26} height={26} />
                          <span>{getCharacter(c.member.key).name[lang]}</span>
                          <small>{tr(lang, 'lv')} {c.member.level} · C{c.member.constellation} · {c.pieces}/5</small>
                        </label>
                      </li>
                    )
                  })}
                </ul>
                {imported.skipped.length > 0 && <p className="hint-line">{tr(lang, 'importSkipped')}: {imported.skipped.join(', ')}</p>}
              </>
            )}
            <div className="import-actions">
              {!imported.error && <button disabled={!imported.picked.length} onClick={() => { setTeam({ ...team, name: '', members: imported.picked.map((i) => imported.chars[i].member), conds: {}, gcsimActions: undefined, script: undefined, gcsimFor: undefined, windows: undefined }); setImported(null) }}>{tr(lang, 'importUse')}</button>}
              <button className="ghost" onClick={() => setImported(null)}>{tr(lang, 'cancel')}</button>
            </div>
          </div>
        </div>
      )}

      <main className="workspace">
        {shortOpen && <p className={`empty-note short-link${shortOpen === 'loading' ? '' : ' warn'}`}>{
          shortOpen === 'loading' ? (lang === 'ru' ? 'Загружаю отряд по ссылке…' : 'Loading the team from the link…')
            : shortOpen === 'missing' ? (lang === 'ru' ? 'По этой короткой ссылке отряда нет: показан отряд по умолчанию.' : 'No team behind this short link: the default team is shown.')
              : (lang === 'ru' ? 'Не удалось загрузить отряд по ссылке (нет связи с сервером): показан отряд по умолчанию. Страницу можно обновить позже.' : 'Could not load the team from the link (no connection to the server): the default team is shown. Reload later.')
        }</p>}
        {narrow && team.members.length > 0 && (
          <PartyStrip lang={lang} members={team.members} active={act} eleColor={ELE_COLOR}
            shares={team.members.map((_, i) => shareOf(i))}
            onAdd={() => setPicking(team.members.length)}
            onPick={(i) => {
              setActive(i)
              // the new card starts under the strip
              const el = partyRef.current
              if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' })
            }} />
        )}
        <div className="party" aria-label={tr(lang, 'team')} ref={partyRef}>
          {[0, 1, 2, 3].map((i) => {
            const m = team.members[i]
            if (narrow && (m ? i !== act : team.members.length > 0 || i > 0)) return null
            if (!m) return (
              <button key={i} className="member-empty" onClick={() => setPicking(team.members.length)} disabled={i > team.members.length}>
                <span className="plus" aria-hidden="true">+</span>
                <span>{tr(lang, 'emptySlot')}</span>
              </button>
            )
            return (
              <MemberCard
                key={`${i}-${m.key}`} lang={lang} index={i} m={m} party={team.members} stats={res.stats[i] ?? {}}
                consGap={((g) => (g ? consGapText(g, lang) : undefined))(gaps.find((g) => g.member === i))}
                conds={conds} condValue={(r) => condValue(team, r)}
                share={res.sim ? res.sim.byMember[i] / res.sim.total : null} dmg={res.sim ? res.sim.byMember[i] / perRot : null}
                hits={res.hits.filter((h) => h.member === i)} detail={detail}
                onChange={(nm) => setMember(i, nm)} onCond={onCond} onRemove={() => remove(i)} onSwap={() => setPicking(i)}
                rank={(keys) => rankWeapons(team, i, keys, lang)}
                rankGcsim={unsupported(toCtx(team)).length ? undefined : (keys) => rankWeaponsGcsim(team, i, keys, gcsimText.current)}
                onAlchemy={() => { saveAlchemy(fromTeam(team.members, i, team.enemy, team.conds)); location.hash = '#/alchemy' }}
                onOptimize={lib ? () => setOptimizing(i) : undefined}
              />
            )
          })}
        </div>

        <aside className={`results${simProgress ? ' recomputing' : ''}`} ref={resultsRef}>
          <div className="results-head">
            <SimProgressBar p={simProgress} lang={lang} slim />
            <Constellation className="stars-deco" />
            {res.sim ? (
              <>
                <div className="big">{fmtShort(res.sim.total / perRot, lang)}</div>
                {res.rotation?.once
                  ? <div className="big-label" title={tr(lang, 'nukeNote')}>{tr(lang, 'perNuke')}<br /><b>{fmtSecs(res.rotation.duration, lang)}</b> {lang === 'ru' ? 'с' : 's'}</div>
                  : <div className="big-label">{tr(lang, 'perRotation')}<br /><b>{fmtInt(res.sim.dps, lang)}</b> {tr(lang, 'dps')}</div>}
              </>
            ) : team.members.length > 0 && <p className="empty-note">{tr(lang, unsupported(toCtx(team)).length ? 'noPresetLacks' : 'noPreset')}</p>}
          </div>
          <div className="results-body">
            {res.sim && (
              <>
                {res.preset && !ownList(team) && (
                  <p className={`preset-desc ${descOpen ? 'open' : ''}`} onClick={() => setDescOpen(!descOpen)} title={descOpen ? undefined : tr(lang, 'showAll')}>{res.preset.description[lang]}</p>
                )}
                {rots.length > 1 && (
                  <div className="rotation-pick">
                    <span>{lang === 'ru' ? 'Ротация:' : 'Rotation:'}</span>
                    <div className="tabs" role="radiogroup" aria-label={lang === 'ru' ? 'Ротация' : 'Rotation'}>
                      {rots.map((r, k) => (
                        <button key={r.preset.id} role="radio" aria-checked={r.preset.id === res.preset!.id} className={r.preset.id === res.preset!.id ? 'on' : ''}
                          disabled={!r.ok} title={r.ok ? undefined : lang === 'ru' ? `Доступно с C${r.cons}` : `From C${r.cons}`}
                          onClick={() => setTeam({ ...team, rotationPick: r.preset.id })}>{rotationLabel(rots, k, lang)}</button>
                      ))}
                    </div>
                  </div>
                )}
                {gaps.length > 0 && (
                  <div className="cons-gaps">
                    {gaps.map((g) => (
                      <p key={g.member}>
                        <span className="cons-gap" aria-hidden="true">!</span>
                        <span>{consGapText(g, lang)}.</span>
                        {g.alt && <span className="cons-gap-alt">{consGapAltLabel(g, lang)} <button className="small ghost" onClick={() => pickPreset(g.alt!.id)}>{presetName(g.alt, lang)}</button></span>}
                      </p>
                    ))}
                  </div>
                )}
                <div className="actions">
                  <button onClick={optimise} disabled={busy}>{busy ? tr(lang, 'optimising') : tr(lang, 'optimise')}</button>
                  <button className="ghost" onClick={addToPool}>{tr(lang, 'compare')}</button>
                </div>
                <section>
                  <h2>{tr(lang, 'byMember')}</h2>
                  <div className="breakdown">
                    {team.members.map((m, i) => {
                      const c = getCharacter(m.key)
                      const v = res.sim!.byMember[i]
                      return (
                        <div key={i} className="bar-row">
                          <img className="side" src={imgUrl('s', m.key)} alt="" width={30} height={30} />
                          <span className="bar-name">{c.name[lang]}</span>
                          <span className="bar"><span style={{ width: `${(v / res.sim!.total) * 100}%`, background: ELE_COLOR[c.element] }} /></span>
                          <span className="num">{fmtShort(v / perRot, lang)}</span>
                          <span className="num pct">{((v / res.sim!.total) * 100).toFixed(1)}%</span>
                        </div>
                      )
                    })}
                  </div>
                </section>
                <Analytics sim={res.sim} members={team.members} perRot={perRot} lang={lang} eleColor={ELE_COLOR} detail={detail} />
              </>
            )}

            {pool.length > 0 && (
              <section className="pool">
                <h2>{tr(lang, 'comparison')}</h2>
                <table>
                  <tbody>
                    {res.sim && poolRes[0]?.sim && (
                      <tr className="current-row">
                        <td><span className="swatch" style={{ background: POOL_COLORS[0] }} />{tr(lang, 'current')}</td>
                        <td className="num">{fmtShort(res.sim.total / perRot, lang)}</td>
                        <td className="num pct">{fmtInt(res.sim.dps, lang)} {tr(lang, 'dps')}</td>
                        <td className="num"><Delta value={(res.sim.total / poolRes[0].sim.total - 1) * 100} /></td>
                        <td />
                      </tr>
                    )}
                    {pool.map((p, i) => {
                      const r = poolRes[i]
                      const first = poolRes[0]?.sim?.total
                      return (
                        <tr key={i}>
                          <td>
                            <span className="swatch" style={{ background: POOL_COLORS[(i + 1) % POOL_COLORS.length] }} />
                            <span className="pool-faces">{p.members.map((m) => <img key={m.key} src={imgUrl('s', m.key)} alt="" width={24} height={24} />)}</span>
                            {poolName(p, i)}
                          </td>
                          <td className="num">{r.sim ? fmtShort(r.sim.total / r.rotation!.rotations, lang) : '–'}</td>
                          <td className="num pct">{r.sim ? `${fmtInt(r.sim.dps, lang)} ${tr(lang, 'dps')}` : ''}</td>
                          <td className="num">{r.sim && first && i > 0 ? <Delta value={(r.sim.total / first - 1) * 100} /> : ''}</td>
                          <td><button className="x dark" aria-label={tr(lang, 'removeFromPool')} title={tr(lang, 'removeFromPool')} onClick={() => setState((s) => ({ ...s, pool: s.pool.filter((_, j) => j !== i) }))}>✕</button></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </section>
            )}

            {res.sim && <Divider ink />}
            {res.sim && (
              <section>
                <h2>{tr(lang, 'charts')}</h2>
                <div className="tabs" role="tablist">
                  {([['dmg', 'chartDmg'], ['base', 'chartBase'], ['dps', 'chartDps']] as const).map(([k, l]) => (
                    <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{tr(lang, l)}</button>
                  ))}
                </div>
                <TrendChart series={series} lang={lang} height={240} />
              </section>
            )}

            {teamConds.length > 0 && (
              <fieldset className="conds team-conds">
                <legend>{tr(lang, 'teamBuffs')}</legend>
                {teamConds.map((r) => <CondControl key={r.key} lang={lang} row={r} value={condValue(team, r)} onCond={onCond} />)}
              </fieldset>
            )}
            {/* the enemy list (app/enemies.ts) waits for its own section with sprites (Max, 2026-11-30): hidden here */}
            {SHOW_ENEMY_PICK && (<>
            <div className="enemy-pick">
              <IconSelect label={tr(lang, 'enemyPick')} searchPlaceholder={tr(lang, 'search')} value={team.enemy.kind ?? ''} empty={tr(lang, 'enemyDefault')}
                onChange={(k) => setTeam({ ...team, enemy: enemyWith(team.enemy, enemyByKey(k)) })}
                options={[{ key: '', label: tr(lang, 'enemyDefault') }, ...ENEMIES.map((e) => ({ key: e.gcsim, label: e.name[lang], tag: Object.entries(e.res).filter(([, v]) => v !== 0.1).map(([el, v]) => `${Math.round(v * 100)}% ${ELE_NAME[el]?.[lang] ?? el}`).join(', ') || undefined }))]} />
              {team.enemy.resBy && <span className="hint-line">{Object.entries(team.enemy.resBy).map(([el, v]) => `${ELE_NAME[el]?.[lang] ?? el}: ${Math.round((v as number) * 100)}%`).join(' · ')}</span>}
              {enemyByKey(team.enemy.kind) && <button className="small ghost" title={tr(lang, 'openWorldHpHint')} onClick={() => setTeam({ ...team, enemy: { ...team.enemy, hp: Math.round(openWorldHp(enemyByKey(team.enemy.kind)!, team.enemy.level)) } })}>{tr(lang, 'openWorldHp', { hp: fmtInt(openWorldHp(enemyByKey(team.enemy.kind)!, team.enemy.level), lang) })}</button>}
            </div>
            </>)}
            <div className="enemy-hp">
              <label title={tr(lang, 'enemyLevel')}><span>{tr(lang, 'enemyLevel')}</span>
                <input type="number" min={1} max={120} value={team.enemy.level} onChange={(e) => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 120) setTeam({ ...team, enemy: { ...team.enemy, level: v } }) }} style={{ width: 64 }} /></label>
              <label title={tr(lang, 'enemyCountHint')}><span>{tr(lang, 'enemyCount')}</span>
                <input type="number" min={1} max={5} value={team.enemy.count ?? 1} onChange={(e) => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 5) setTeam({ ...team, enemy: { ...team.enemy, count: v > 1 ? v : undefined } }) }} style={{ width: 52 }} /></label>
              <label title={tr(lang, 'enemyResHint')}><span>{tr(lang, 'enemyRes')}</span>
                <input type="number" min={-100} max={100} step={5} value={Math.round(team.enemy.res * 100)} onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) setTeam({ ...team, enemy: { ...team.enemy, res: v / 100, resBy: undefined, kind: undefined } }) }} style={{ width: 64 }} />%</label>
            </div>
            <label className="enemy-hp" title={tr(lang, 'enemyHpHint')}>
              <span>{tr(lang, 'enemyHp')}</span>
              <input type="number" min={0} step={100000} placeholder="—" value={team.enemy.hp ?? ''}
                onChange={(e) => { const v = +e.target.value; setTeam({ ...team, enemy: { ...team.enemy, hp: v > 0 ? v : undefined } }) }} />
              {team.enemy.hp && res.sim && res.rotation?.killedAt !== undefined && (res.rotation.killRotations === undefined
                ? <b>{tr(lang, 'killedIn', { s: (Math.round(res.rotation.killedAt * 10) / 10).toLocaleString(lang) })}</b>
                : <b>{tr(lang, 'killedInRotations', { s: Math.round(res.rotation.killedAt).toLocaleString(lang), n: (Math.round(res.rotation.killRotations * 10) / 10).toLocaleString(lang) })}</b>)}
            </label>
            <p className="foot">{tr(lang, 'enemy', { lvl: team.enemy.level, res: Math.round(team.enemy.res * 100) })}.</p>
          </div>
        </aside>
      </main>
      {res.rotation && res.sim && <Divider />}

      {res.rotation && res.sim && narrow && (
        <div ref={tlRef}>
          <TimelinePortrait lang={lang} members={team.members} rotation={res.rotation} sim={res.sim} conds={conds} windows={{ ...res.windows, ...team.windows }} eleColor={ELE_COLOR} />
        </div>
      )}
      {res.rotation && res.sim && !narrow && (
        <RotationTimeline team={{ members: team.members, active: res.rotation.active, conds: team.conds, enemy: team.enemy }}
          rotation={res.rotation} sim={res.sim} conds={conds} lang={lang} eleColor={ELE_COLOR} windows={res.windows} moved={team.windows}
          onMove={(k, ws) => setState((s) => { const w = { ...(s.team.windows ?? {}) }; if (ws) w[k] = ws; else delete w[k]; return { ...s, team: { ...s.team, windows: w } } })} />
      )}

      {team.members.length > 0 && <GcsimPanel key={teamSig} conds={conds} onProgress={setSimProgress} onAverages={(a) => { setRunAverages(team, a); setRunTick((n) => n + 1) }} onRotation={(rot, win) => { setRunRotation(team, rot, win); setRunTick((n) => n + 1) }} onText={(sc) => { gcsimText.current = sc }} ctx={toCtx(team)} lang={lang} eleColor={ELE_COLOR} presetScript={res.preset?.script} timeline={res.preset?.timeline} ownRotation={!!res.preset}
        actions={team.gcsimFor === teamSig ? team.gcsimActions : undefined} script={team.gcsimFor === teamSig ? team.script : undefined}
        onActions={(a) => setState((s) => ({ ...s, team: { ...s.team, gcsimActions: a, gcsimFor: teamSig, script: s.team.gcsimFor === teamSig ? s.team.script : undefined } }))}
        onScript={(sc) => setState((s) => ({ ...s, team: { ...s.team, script: sc, gcsimFor: teamSig, gcsimActions: s.team.gcsimFor === teamSig ? s.team.gcsimActions : undefined } }))} />}

      <SiteFooter lang={lang} page="calc" />
      {narrow && res.sim && !resultsSeen && (
        <ResultBar lang={lang} value={res.sim.total / perRot} sig={teamSig} total={fmtShort(res.sim.total / perRot, lang)} dps={res.rotation?.once ? fmtSecs(res.rotation.duration, lang) : fmtInt(res.sim.dps, lang)} unit={res.rotation?.once ? (lang === 'ru' ? 'с' : 's') : 'DPS'}
          parts={team.members.map((m, i) => ({ color: ELE_COLOR[getCharacter(m.key).element], share: shareOf(i) ?? 0 }))}
          onOpen={() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
      )}

      {askTour && <TourAsk lang={lang} onAnswer={(yes) => { answerTour(yes); setAskTour(false) }} onLater={() => { sessionStorage.setItem('tourAsked', '1'); setAskTour(false) }} />}
      {askFirst && !askTour && (
        <div className="import-dialog first-visit" role="dialog" aria-modal="true" {...firstBackdrop}>
          <div className="import-box">
            <h3>{lang === 'ru' ? 'Что будем считать?' : 'What shall we calculate?'}</h3>
            <div className="first-choices">
              <button onClick={() => answerFirst(false)}><b>{lang === 'ru' ? 'Любого персонажа' : 'Any character'}</b><small>{lang === 'ru' ? 'Готовые отряды и сборки по стандарту KQM' : 'Ready teams and KQM-standard builds'}</small></button>
              <button onClick={() => answerFirst(true)}><b>{lang === 'ru' ? 'Моих персонажей' : 'My characters'}</b><small>{lang === 'ru' ? 'Из библиотеки «Аллогены»' : 'From the Allogenes library'}</small></button>
            </div>
          </div>
        </div>
      )}
      {sharing && (
        <ShareDialog lang={lang} narrow={narrow} link={teamLink} card={res.sim && res.rotation && team.members.length ? cardOf : null}
          fileName={cardFile} onClose={() => setSharing(false)} />
      )}
      {optimizing !== null && lib && team.members[optimizing] && (
        <OptimizerDialog lang={lang} team={team} member={optimizing} lib={lib} saveLib={saveLib} onClose={() => setOptimizing(null)}
          onApply={(i, m) => setMember(i, m)}
          onApplyAll={(ms) => setTeam({ ...team, members: team.members.map((x, j) => ms[j] ?? x) })} />
      )}
      {teamPick && (
        <TeamPicker lang={lang} saved={saved} onClose={closeTeamPick}
          current={{ preset: savedNow || team.gcsimActions ? undefined : res.preset?.variantOf?.of ?? res.preset?.id, saved: savedNow?.id, keys: team.members.map((m) => m.key) }}
          onPreset={pickPreset} onSaved={pickSaved} onNew={pickNew} onCustom={pickCustom} onRemoveSaved={removeTeam} />
      )}
      {picking !== null && (
        <Picker lang={lang} taken={team.members.map((m) => m.key)} onPick={pick} onClose={() => setPicking(null)}
          onPickBuild={(b) => {
            const slot = lib && buildToMember(b, lib, defaultMember(b.charKey).weapon)
            if (!slot || picking === null) return
            const members = [...team.members]
            const member = { ...slot.member, buildId: b.id, buildRev: b.rev }
            if (picking < members.length) members[picking] = member
            else members.push(member)
            setTeam({ ...team, members, name: '' })
            setPicking(null)
          }}
          onPickLibChar={(ch) => {
            if (picking === null) return
            const key = siteKey(ch)
            const d = defaultMember(key)
            const member: MemberInput = { ...d, level: ch.level, ...(ch.ascension < ascensionFor(ch.level) ? { ascended: false } : {}), constellation: ch.constellation, talents: { ...ch.talent } }
            const members = [...team.members]
            if (picking < members.length) members[picking] = member
            else members.push(member)
            setTeam({ ...team, members, name: '' })
            setPicking(null)
          }} />
      )}
    </div>
  )
}
