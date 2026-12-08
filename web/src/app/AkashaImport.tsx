// Import from Akasha (akasha.cv): three steps, because Akasha cannot be called from this site (no CORS, a Cloudflare
// check) and no public proxy is used. The player drags the export link to their bookmarks bar once, opens their Akasha
// profile, clicks the bookmark (it saves a file with their builds), and drops the file here; the usual import wizard
// takes it from there. core/library/akasha.ts has the export and the conversion.
import { useEffect, useRef, useState } from 'react'
import { useBackdropClose } from './backdrop'
import type { Lang } from '../core/engine/types'
import { AKASHA_EXPORT, akashaKeys, type AkashaBuild, type AkashaExport } from '../core/library/akasha'
import { SLOTS } from '../core/library/types'
import charIndex from '../data/characterIndex.json'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'
import { ArtifactIcon, imgUrl, Tile } from './icons'

const CHAR_NAME = new Map((charIndex as { key: string; name: Record<Lang, string>; rarity: number }[]).map((c) => [c.key, { en: c.name.en, ru: c.name.ru, rarity: c.rarity }]))
const weapons = weaponsJson as unknown as Record<string, { name: Record<Lang, string>; rarity: number }>
const sets = setsJson as unknown as Record<string, { name: Record<Lang, string> }>

export function AkashaImport({ lang, onFile, onClose }: { lang: Lang; onFile: () => void; onClose: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [uid, setUid] = useState(() => localStorage.getItem('akashaUid') ?? '')
  const [copied, setCopied] = useState(false)
  const backdrop = useBackdropClose(onClose)
  // React does not render javascript: links, so the bookmarklet's href is set on the element itself
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => { link.current?.setAttribute('href', AKASHA_EXPORT) }, [])
  const ok = /^\d{9,10}$/.test(uid.trim())
  return (
    <div className="import-dialog" role="dialog" aria-modal="true" aria-label="Akasha" {...backdrop}>
      <div className="import-box akasha">
        <h3>{t('Import from Akasha', 'Импорт из Akasha')}</h3>
        <p className="wiz-note">{t('Akasha does not let other sites read its data directly, so the export runs on your own Akasha page (the same requests the page makes itself) and hands the builds over to this tab.', 'Akasha не даёт другим сайтам читать свои данные напрямую, поэтому выгрузка запускается на своей странице Akasha (те же запросы, что делает сама страница) и передаёт сборки сюда.')}</p>
        <ol className="akasha-steps">
          <li>
            <b>{t('Once: drag this link to your bookmarks bar', 'Один раз: перетащить эту ссылку на панель закладок')}</b>
            <div className="akasha-row">
              <a ref={link} className="bookmarklet" onClick={(e) => e.preventDefault()} title={t('Drag me to the bookmarks bar', 'Перетащить на панель закладок')}>Nukvah ← Akasha</a>
              <button type="button" className="small ghost" onClick={async () => { await navigator.clipboard.writeText(AKASHA_EXPORT); setCopied(true) }}>{copied ? t('Copied', 'Скопировано') : t('Copy the code', 'Скопировать код')}</button>
            </div>
            <small>{t('(or make a bookmark by hand and paste the copied code as its address)', '(или создать закладку вручную и вставить скопированный код в поле адреса)')}</small>
          </li>
          <li>
            <b>{t('Open your Akasha profile', 'Открыть свой профиль на Akasha')}</b>
            <div className="akasha-row">
              <input inputMode="numeric" placeholder="UID" value={uid} onChange={(e) => setUid(e.target.value)} aria-label="UID" />
              <a className={`button ${ok ? '' : 'disabled'}`} href={ok ? `https://akasha.cv/profile/${uid.trim()}` : undefined} target="_blank" rel="noreferrer"
                onClick={() => ok && localStorage.setItem('akashaUid', uid.trim())}>{t('Open akasha.cv', 'Открыть akasha.cv')}</a>
            </div>
            <small>{t('Akasha only knows the characters you showcased in the game and refreshed there.', 'Akasha знает только персонажей из витрины в игре, обновлённых у них на сайте.')}</small>
          </li>
          <li><b>{t('On that page, click the "Nukvah ← Akasha" bookmark', 'На той странице нажать закладку «Nukvah ← Akasha»')}</b><br />
            <small>{t('A box there shows the progress (one request per build, a few seconds). Then Nukvah opens in a new tab with your builds, ready to choose which to import.', 'Там появится окошко с прогрессом (по запросу на сборку, несколько секунд). Потом Nukvah откроется в новой вкладке со сборками: останется выбрать, какие импортировать.')}</small></li>
          <li><b>{t('Only if the browser blocked the new tab', 'Только если браузер заблокировал новую вкладку')}</b>
            <br /><small>{t('the builds are saved as akasha-<UID>.json in your Downloads folder instead; bring that file here.', 'сборки сохранятся файлом akasha-<UID>.json в папку «Загрузки», его остаётся выбрать здесь.')}</small>
            <div className="akasha-row"><button type="button" className="ghost" onClick={onFile}>{t('Choose the file', 'Выбрать файл')}</button></div>
          </li>
        </ol>
        <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Close', 'Закрыть')}</button></div>
      </div>
    </div>
  )
}

/** Which of the export's builds to bring in: grouped by character, all ticked to start with (each character's newest
 * build first: it becomes "As in the game"). */
/** Which of the profile's builds to bring in: each build is a card with the character, the weapon and the five
 *  pieces it wears, picked or not by a click; a character with several builds has them side by side under its name. */
export function AkashaPick({ lang, x, onPick, onClose }: { lang: Lang; x: AkashaExport; onPick: (x: AkashaExport) => void; onClose: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const nameOf = (b: AkashaBuild, k = akashaKeys(b)) => (k.char && CHAR_NAME.get(k.char)?.[lang]) || b.name
  const builds = [...x.builds].map((b, i) => ({ b, i, k: akashaKeys(b) })).sort((p, q) => nameOf(p.b, p.k).localeCompare(nameOf(q.b, q.k), lang) || q.b.updated - p.b.updated)
  const [on, setOn] = useState<Set<number>>(() => new Set(builds.map((e) => e.i)))
  const backdrop = useBackdropClose(onClose)
  const chars = [...new Set(builds.map((e) => e.b.name))]
  const flip = (i: number) => setOn((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n })
  const flipChar = (name: string) => {
    const ids = builds.filter((e) => e.b.name === name).map((e) => e.i)
    const all = ids.every((i) => on.has(i))
    setOn((s) => { const n = new Set(s); for (const i of ids) { if (all) n.delete(i); else n.add(i) } return n })
  }
  // Akasha's own label of the build it sees on the character now
  const label = (type: string) => (!type || type === 'current' ? t('current', 'текущая') : type)
  return (
    <div className="import-dialog" role="dialog" aria-modal="true" aria-label="Akasha" {...backdrop}>
      <div className="import-box wizard akasha-pick">
        <h2>{t('Which builds to import', 'Какие сборки импортировать')}</h2>
        <div className="wiz-sum">
          <span className="new"><b>{on.size}</b>{t(`of ${builds.length} builds`, `из ${builds.length} сборок`)}</span>
          <span><b>{chars.filter((c) => builds.some((e) => e.b.name === c && on.has(e.i))).length}</b>{t('characters', 'персонажей')}</span>
          <span className="bar-gap" />
          <button type="button" className="small ghost" onClick={() => setOn(new Set(builds.map((e) => e.i)))}>{t('All', 'Все')}</button>
          <button type="button" className="small ghost" onClick={() => setOn(new Set())}>{t('None', 'Ничего')}</button>
        </div>
        <div className="wiz-body">
          <p className="wiz-note">{t("A character's newest chosen build becomes \"As in the game\"; the others come in as named builds.", 'Самая свежая выбранная сборка персонажа станет «Как в игре», остальные придут как именованные.')}</p>
          <div className="ak-grid">
            {chars.map((c) => {
              const mine = builds.filter((e) => e.b.name === c)
              const all = mine.every((e) => on.has(e.i))
              return (
                <section key={c} className={`ak-char ${mine.length > 1 ? 'many' : ''}`}>
                  {mine.length > 1 && <button type="button" className="ak-char-head" aria-pressed={all} onClick={() => flipChar(c)}><b>{nameOf(mine[0].b, mine[0].k)}</b><small>{mine.filter((e) => on.has(e.i)).length} / {mine.length}</small></button>}
                  <div className="ak-builds">
                    {mine.map(({ b, i, k }) => {
                      const ch = k.char ? CHAR_NAME.get(k.char) : undefined
                      const w = k.weapon ? weapons[k.weapon] : undefined
                      return (
                        <button key={i} type="button" className={`ak-build ${on.has(i) ? 'on' : ''}`} aria-pressed={on.has(i)} onClick={() => flip(i)}>
                          <span className="ak-top">
                            {k.char && ch ? <Tile src={imgUrl('c', k.char)} rarity={ch.rarity} size={52} /> : <span className="tile none" style={{ width: 52, height: 52 }} />}
                            {k.weapon && w ? <Tile src={imgUrl('w', k.weapon)} rarity={w.rarity} size={52} /> : <span className="tile none" style={{ width: 52, height: 52 }} />}
                            <span className="ak-text">
                              <b>{nameOf(b, k)}</b>
                              <span>{w ? `${w.name[lang]} R${b.weapon!.refinement}` : b.weapon ? b.weapon.name : t('no weapon', 'без оружия')}</span>
                              <small>{t('Lv.', 'Ур.')} {b.level} · C{b.constellation} · <i>{label(b.type)}</i>{b.top !== undefined && <em title={b.board}>{b.board ? `${b.board} · ` : ''}{t('top', 'топ')} {Math.max(1, Math.ceil(b.top * 100))}%</em>}</small>
                            </span>
                            <span className="ak-check" aria-hidden="true">✓</span>
                          </span>
                          <span className="ak-arts">
                            {SLOTS.map((sl) => {
                              const a = k.arts[sl]
                              return a?.set ? <span key={sl} className={`tile r${a.rarity}`} style={{ width: 40, height: 40 }} title={sets[a.set]?.name[lang]}><ArtifactIcon set={a.set} slot={sl} size={40} /><i>+{a.level}</i></span> : <span key={sl} className="tile none" style={{ width: 40, height: 40 }} />
                            })}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
        <div className="import-actions">
          <button className="ghost" onClick={onClose}>{t('Cancel', 'Отмена')}</button>
          <button disabled={!on.size} onClick={() => onPick({ ...x, builds: x.builds.filter((_, i) => on.has(i)) })}>{t('Continue', 'Дальше')}</button>
        </div>
      </div>
    </div>
  )
}
