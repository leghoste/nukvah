// Legal: who owns what on Nukvah, under which licences, and the credits third-party material asks for. Not in the
// navigation: the footer's "Details" opens it. Kept in step with NOTICE.md, LICENSE-ADDITIONAL-TERMS.md and
// THIRD_PARTY_NOTICES.md, which hold the full texts. Route: #/legal.
import type { ReactNode } from 'react'
import type { Lang } from '../core/engine/types'
import site from '../data/site.json'
import { PageHead } from './parts'

const GCSIM_COMMIT = 'cc504297b85e86172a4744a94ef55522bed2644f'
const X = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>
const repo = (path: string) => `${site.repo}/blob/main/${path}`

export function Legal({ lang }: { lang: Lang }) {
  const ru = lang === 'ru'
  const go = <X href="https://github.com/frzyc/genshin-optimizer">Genshin Optimizer</X>
  const gcsim = <X href={`https://github.com/genshinsim/gcsim/tree/${GCSIM_COMMIT}`}>gcsim</X>
  const wiki = <X href="https://genshin-impact.fandom.com/">Genshin Impact Wiki</X>
  const amber = <X href="https://gi.yatta.moe/">Project Amber</X>
  const kqm = <X href="https://keqingmains.com/">KeqingMains</X>
  const ccBySa3 = <X href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</X>
  const ccBySa4 = <X href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</X>
  const agpl = <X href={repo('LICENSE')}>GNU AGPL v3</X>
  const credit = `Source: Nukvah (${site.url}), CC BY-SA 4.0`
  const based = 'Based on Nukvah by leghoste'
  return (
    <>
      <PageHead title={ru ? 'Лицензии' : 'Licences'} />
      <article className="legal">
        {ru ? (
          <>
            <p>© 2026 {site.owner}. Nukvah: фанатский сайт, не связанный с HoYoverse и не одобренный ею. Genshin Impact, его изображения, названия и игровые данные © COGNOSPHERE / HoYoverse.</p>

            <h3>Лицензии Nukvah</h3>
            <ul>
              <li>Исходный код (web/, tools/): {agpl} или более поздняя версия, с дополнительными условиями ниже. <X href={site.repo}>Исходный код</X> открыт.</li>
              <li>Собственные тексты, глоссарий, дизайн интерфейса и собранные Nukvah наборы данных: {ccBySa4}.</li>
              <li>Материалы третьих сторон ниже: на их собственных условиях, эти лицензии на них не распространяются.</li>
            </ul>

            <h3>Дополнительные условия (AGPL v3, раздел 7)</h3>
            <ol>
              <li>Указание авторства (7(b)). Тот, кто распространяет программу или даёт пользователям доступ к ней по сети, в изменённом или исходном виде, сохраняет в интерфейсе заметную надпись «{based}» со ссылкой на <X href={site.repo}>{site.repo.replace('https://', '')}</X>. Место и оформление можно подстроить под свой интерфейс.</li>
              <li>Происхождение (7(c)). Изменённые версии помечаются как отличные от оригинала и не выдаются за Nukvah.</li>
            </ol>

            <h3>Как ссылаться на тексты и данные Nukvah</h3>
            <p><code>{credit}</code></p>

            <h3>Материалы третьих сторон</h3>
            <ul>
              <li>Названия, изображения и данные Genshin Impact © COGNOSPHERE / HoYoverse, Nukvah их не лицензирует. Иконки персонажей, оружия, артефактов и талантов взяты из репозитория {go}; портреты противников и иконки статусов загружены с {amber}, значок раздела «Алхимия» с {wiki}.</li>
              <li>{go}: игровые данные, формулы урона, эффекты оружия и сетов, значки элементов и характеристик. Лицензия MIT, © 2020-present frzyc.</li>
              <li>{gcsim} (коммит <code>{GCSIM_COMMIT.slice(0, 7)}</code>): работает в браузере как WebAssembly, с нашими изменениями: добавлены Митя, Валерий, Весна, Лохен, Анастасия и Даника, которых в gcsim пока нет, а Водяница, Линнея, Качина и Нефер взяты из открытых запросов в gcsim (<X href="https://github.com/genshinsim/gcsim/pull/3274">#3274</X> Charlie-Zheng, <X href="https://github.com/genshinsim/gcsim/pull/2596">#2596</X> comfsim, <X href="https://github.com/genshinsim/gcsim/pull/2697">#2697</X> danieldlc01, <X href="https://github.com/genshinsim/gcsim/pull/3285">#3285</X> Matoba004) с нашими исправлениями. Лицензия AGPL-3.0; версии до 2.47.2 включительно выпущены под MIT. Исходный код: этот коммит и наши правки в <X href="https://github.com/leghoste/nukvah/tree/main/tools/gcsim-patches">tools/gcsim-patches</X>, собирает их <X href="https://github.com/leghoste/nukvah/blob/main/tools/build-gcsim.sh">build-gcsim.sh</X>.</li>
              <li>{wiki}: сопротивления противников по состояниям, элементальные щиты, теги способностей, местные легенды, даты выхода, роли персонажей. Тексты под лицензией {ccBySa3}; у каждой записи сохранена ссылка на страницу вики.</li>
              <li>{amber}: тексты игры на английском и русском, архив противников, именные карты.</li>
              <li><X href="https://github.com/DGP-Studio/Snap.Metadata">Snap.Metadata</X>: игровые таблицы и тексты персонажей, оружия и сетов, которых ещё нет в Genshin Optimizer (сейчас Анастасия, Даника и предметы 7.3). Лицензия MIT, © DGP Studio. Их иконки взяты с <X href="https://enka.network/">Enka.Network</X> по именам игровых файлов.</li>
              <li>{kqm}: данные быстрых гайдов (оружие, сеты, мейн-статы, отряды) © KQM, у каждой записи ссылка на раздел гайда. Тексты гайдов не копируются, Nukvah их не лицензирует.</li>
              <li>Баннеры в разделе «Миры». С самих сайтов, ведут на них: <X href="https://gcsim.app/">gcsim</X> (юбилейный арт Genshin Impact), <X href="https://keqingmains.com/">KeqingMains</X> (баннер KQM), <X href="https://wiki.hoyolab.com/pc/genshin/home">HoYoWiki</X> (баннер HoYoWiki), <X href="https://enka.network/">Enka.Network</X>, {wiki} (картинка сообщества вики); у Genshin Optimizer и nanoka.cc их значки. Из игры: храм Сурастаны (Akasha), гавань Ли Юэ (KQM Theorycrafting Library), снимок экрана (genshin.aspirine.su), именная карта Эмбер (Project Amber). Арты и снимки игры © COGNOSPHERE / HoYoverse, остальное принадлежит владельцам этих сайтов.</li>
              <li>Шрифты <X href="https://fonts.google.com/specimen/Golos+Text">Golos Text</X> и <X href="https://fonts.google.com/specimen/Philosopher">Philosopher</X> через Google Fonts, лицензия <X href="https://openfontlicense.org/">SIL Open Font License 1.1</X>.</li>
            </ul>

            <h3>Полные тексты</h3>
            <p className="legal-files">
              <X href={repo('LICENSE')}>LICENSE</X><X href={repo('LICENSE-ADDITIONAL-TERMS.md')}>LICENSE-ADDITIONAL-TERMS.md</X><X href={repo('NOTICE.md')}>NOTICE.md</X><X href={repo('THIRD_PARTY_NOTICES.md')}>THIRD_PARTY_NOTICES.md</X>
            </p>
          </>
        ) : (
          <>
            <p>© 2026 {site.owner}. Nukvah is a fan site, not affiliated with or endorsed by HoYoverse. Genshin Impact, its images, names and game data © COGNOSPHERE / HoYoverse.</p>

            <h3>Nukvah’s licences</h3>
            <ul>
              <li>Source code (web/, tools/): {agpl} or later, with the additional terms below. The <X href={site.repo}>source code</X> is public.</li>
              <li>Original texts, the glossary, the interface design and datasets compiled by Nukvah: {ccBySa4}.</li>
              <li>Third-party material below: under its own terms, not covered by these licences.</li>
            </ul>

            <h3>Additional terms (AGPL v3, section 7)</h3>
            <ol>
              <li>Attribution (7(b)). Anyone who conveys the program, or makes a modified or unmodified version available to users over a network, keeps a reasonably visible notice in its interface that reads “{based}” and links to <X href={site.repo}>{site.repo.replace('https://', '')}</X>. Its placement and styling may be adapted.</li>
              <li>Origin (7(c)). Modified versions are marked as different from the original and are not presented as Nukvah.</li>
            </ol>

            <h3>How to credit Nukvah texts or data</h3>
            <p><code>{credit}</code></p>

            <h3>Third-party material</h3>
            <ul>
              <li>Genshin Impact names, images and game data © COGNOSPHERE / HoYoverse, not licensed by Nukvah. Character, weapon, artifact and talent icons come from the {go} repository; enemy portraits and status icons are fetched from {amber}, the Alchemy section’s icon from {wiki}.</li>
              <li>{go}: game data, damage formulas, weapon and set effects, element and stat glyphs. MIT License, © 2020-present frzyc.</li>
              <li>{gcsim} (commit <code>{GCSIM_COMMIT.slice(0, 7)}</code>): runs in the browser as WebAssembly, with our changes: Mitya, Valeriy, Vesna, Lohen, Anastasya and Danica added, whom gcsim does not have yet, and Vodyanitsa, Linnea, Kachina and Nefer taken from open gcsim pull requests (<X href="https://github.com/genshinsim/gcsim/pull/3274">#3274</X> by Charlie-Zheng, <X href="https://github.com/genshinsim/gcsim/pull/2596">#2596</X> by comfsim, <X href="https://github.com/genshinsim/gcsim/pull/2697">#2697</X> by danieldlc01, <X href="https://github.com/genshinsim/gcsim/pull/3285">#3285</X> by Matoba004) with our fixes. AGPL-3.0; releases up to and including 2.47.2 were MIT. Its corresponding source is that commit plus our changes in <X href="https://github.com/leghoste/nukvah/tree/main/tools/gcsim-patches">tools/gcsim-patches</X>, built by <X href="https://github.com/leghoste/nukvah/blob/main/tools/build-gcsim.sh">build-gcsim.sh</X>.</li>
              <li>{wiki}: enemy RES by state, elemental shields, ability tags, Local Legends, release dates, character roles. Text under {ccBySa3}; every entry keeps a link to its wiki page.</li>
              <li>{amber}: game text in English and Russian, the enemy archive, namecards.</li>
              <li><X href="https://github.com/DGP-Studio/Snap.Metadata">Snap.Metadata</X>: game tables and texts of characters, weapons and sets Genshin Optimizer does not have yet (now Anastasya, Danica and the 7.3 items). MIT License, © DGP Studio. Their icons come from <X href="https://enka.network/">Enka.Network</X> by the game's file names.</li>
              <li>{kqm}: quick-guide data (weapons, sets, main stats, teams) © KQM, each entry linked to its guide section. Guide text is not copied and not licensed by Nukvah.</li>
              <li>The banners in Realms. From the sites themselves, linking back to them: <X href="https://gcsim.app/">gcsim</X> (Genshin Impact anniversary art), <X href="https://keqingmains.com/">KeqingMains</X> (the KQM banner), <X href="https://wiki.hoyolab.com/pc/genshin/home">HoYoWiki</X> (the HoYoWiki banner), <X href="https://enka.network/">Enka.Network</X>, {wiki} (the wiki’s community image); Genshin Optimizer and nanoka.cc show their icons. From the game: the Surasthana temple (Akasha), Liyue Harbor (KQM Theorycrafting Library), a screenshot (genshin.aspirine.su), Amber’s namecard (Project Amber). Game art and screenshots © COGNOSPHERE / HoYoverse; the rest belongs to those sites’ owners.</li>
              <li>Fonts: <X href="https://fonts.google.com/specimen/Golos+Text">Golos Text</X> and <X href="https://fonts.google.com/specimen/Philosopher">Philosopher</X> via Google Fonts, under the <X href="https://openfontlicense.org/">SIL Open Font License 1.1</X>.</li>
            </ul>

            <h3>Full texts</h3>
            <p className="legal-files">
              <X href={repo('LICENSE')}>LICENSE</X><X href={repo('LICENSE-ADDITIONAL-TERMS.md')}>LICENSE-ADDITIONAL-TERMS.md</X><X href={repo('NOTICE.md')}>NOTICE.md</X><X href={repo('THIRD_PARTY_NOTICES.md')}>THIRD_PARTY_NOTICES.md</X>
            </p>
          </>
        )}
      </article>
    </>
  )
}
