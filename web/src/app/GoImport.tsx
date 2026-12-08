// Import from Genshin Optimizer: GO's database lives in its own page's storage, so a bookmarklet run there reads it
// and hands it to this tab (core/library/go.ts), the way the Akasha export works; GO's own GOOD download is the
// fallback, through the usual file import.
import { useEffect, useRef, useState } from 'react'
import { useBackdropClose } from './backdrop'
import type { Lang } from '../core/engine/types'
import { GO_EXPORT } from '../core/library/go'

export function GoImport({ lang, onFile, onClose }: { lang: Lang; onFile: () => void; onClose: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [copied, setCopied] = useState(false)
  const backdrop = useBackdropClose(onClose)
  // React does not render javascript: links, so the bookmarklet's href is set on the element itself
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => { link.current?.setAttribute('href', GO_EXPORT) }, [])
  return (
    <div className="import-dialog" role="dialog" aria-modal="true" aria-label="Genshin Optimizer" {...backdrop}>
      <div className="import-box akasha">
        <h3>{t('Import from Genshin Optimizer', 'Импорт из Genshin Optimizer')}</h3>
        <p className="wiz-note">{t('Genshin Optimizer keeps its database in your browser, on its own page, where other sites cannot read it. The bookmark below reads it there and hands it over to this tab: everything entered by hand or imported into GO comes along, builds and teams included. A bookmark made before 4 December does not take builds and teams: drag it again.', 'Genshin Optimizer хранит базу в браузере, на своей странице, и другие сайты её не видят. Закладка ниже читает базу там и передаёт сюда: всё, что вносилось в GO руками или импортом, приедет целиком, со сборками и отрядами. Закладка, сделанная до 4 декабря, сборки и отряды не берёт: её нужно перетащить заново.')}</p>
        <ol className="akasha-steps">
          <li>
            <b>{t('Once: drag this link to your bookmarks bar', 'Один раз: перетащить эту ссылку на панель закладок')}</b>
            <div className="akasha-row">
              <a ref={link} className="bookmarklet" onClick={(e) => e.preventDefault()} title={t('Drag me to the bookmarks bar', 'Перетащить на панель закладок')}>Nukvah ← GO</a>
              <button type="button" className="small ghost" onClick={async () => { await navigator.clipboard.writeText(GO_EXPORT); setCopied(true) }}>{copied ? t('Copied', 'Скопировано') : t('Copy the code', 'Скопировать код')}</button>
            </div>
            <small>{t('(or make a bookmark by hand and paste the copied code as its address)', '(или создать закладку вручную и вставить скопированный код в поле адреса)')}</small>
          </li>
          <li>
            <b>{t('Open Genshin Optimizer in this browser', 'Открыть Genshin Optimizer в этом браузере')}</b>
            <div className="akasha-row"><a className="button" href="https://frzyc.github.io/genshin-optimizer/" target="_blank" rel="noreferrer">{t('Open Genshin Optimizer', 'Открыть Genshin Optimizer')}</a></div>
            <small>{t('The database that is active in GO comes over; switch it in GO first if you keep several.', 'Приедет база, активная в GO. Если их несколько, сначала переключи нужную там.')}</small>
          </li>
          <li><b>{t('On that page, click the "Nukvah ← GO" bookmark', 'На той странице нажать закладку «Nukvah ← GO»')}</b><br />
            <small>{t('Nukvah opens in a new tab with the import, ready to check and apply.', 'Nukvah откроется в новой вкладке с импортом: останется проверить и применить.')}</small></li>
          <li><b>{t('Without the bookmark', 'Без закладки')}</b>
            <br /><small>{t('In GO: Settings, Database, Download. Bring that file here.', 'В GO: Settings, Database, Download. Полученный файл выбрать здесь.')}</small>
            <div className="akasha-row"><button type="button" className="ghost" onClick={onFile}>{t('Choose the file', 'Выбрать файл')}</button></div>
          </li>
        </ol>
        <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Close', 'Закрыть')}</button></div>
      </div>
    </div>
  )
}
