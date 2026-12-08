// The tour's steps per section (app/Tour.tsx draws them). A step outlines one zone: the box around every match of its
// selectors (inside the first visible match of `scope`, when given). A step whose zone is not on the page (a phone-only
// strip on a computer, a timeline of a team without a rotation) is passed over. `go` is the offer to use the thing at
// once: a click on that element (an input gets the focus), or a section to open.
// A layout change or a new feature updates these steps in the same change (Max, 5 Dec 2026): docs/TOUR.md, checked by
// tourSteps.test.ts.
import type { TourPage } from './tourState'

export type Txt = { en: string; ru: string }
export type TourStep = {
  at: string[]
  scope?: string
  /** only in the computer or the phone layout (app/narrow.ts) */
  only?: 'wide' | 'narrow'
  title: Txt
  text: Txt
  go?: { label: Txt; click?: string; href?: string }
}

export const TOUR_STEPS: Record<TourPage, TourStep[]> = {
  calc: [
    {
      at: ['.preset-pick'],
      title: { en: 'Team', ru: 'Отряд' },
      // (Max, 8 Dec 2026: the team menu became a window with three tabs, app/TeamPicker.tsx)
      text: { en: 'Recommended teams with their rotation and damage, teams by character, and saved ones.', ru: 'Рекомендуемые отряды с ротацией и уроном, отряды по персонажу и свои сохранённые.' },
      go: { label: { en: 'Pick a team', ru: 'Выбрать отряд' }, click: '.preset-pick .team-pick-btn' },
    },
    {
      at: ['.party-strip'], only: 'narrow',
      title: { en: 'Members', ru: 'Состав' },
      text: { en: 'A tap opens a member’s card; the bar under the portrait is their share of the damage.', ru: 'Тап открывает карточку персонажа; полоска под портретом — его доля урона.' },
    },
    {
      scope: '.party .member', at: ['.member-head', '.levels', '.gear-row'],
      title: { en: 'Character', ru: 'Персонаж' },
      text: { en: 'The portrait swaps the character; level, constellation, talents, weapon and set are right here.', ru: 'Портрет меняет персонажа; уровень, созвездие, таланты, оружие и сет — здесь же.' },
      go: { label: { en: 'Swap', ru: 'Заменить' }, click: '.party .member .face' },
    },
    {
      scope: '.party .member', at: ['.mode-switch', '.mode-switch + *'],
      title: { en: 'Stats', ru: 'Характеристики' },
      text: { en: 'Numbers from the character screen in the game, the KQM standard, or a build from Allogenes.', ru: 'Цифры с экрана персонажа в игре, стандарт KQM или сборка из Аллогенов.' },
      go: { label: { en: 'Enter in-game numbers', ru: 'Ввести цифры из игры' }, click: '.party .member .screen-grid input' },
    },
    {
      // (the button is there once Allogenes has a library: App.tsx passes onOptimize then)
      scope: '.party .member', at: ['.to-optimizer'],
      title: { en: 'Build finder', ru: 'Подбор сборки' },
      text: { en: 'The best artifacts from Allogenes for this character: for the team’s damage, the character’s own, or the character alone.', ru: 'Лучшие артефакты из Аллогенов для этого персонажа: под урон отряда, свой урон или персонажа отдельно.' },
      go: { label: { en: 'Find a build', ru: 'Подобрать' }, click: '.party .member .to-optimizer' },
    },
    {
      at: ['.results .results-head', '.results .actions'], only: 'wide',
      title: { en: 'Team damage', ru: 'Урон отряда' },
      text: { en: 'Per rotation and per second (a nuke: over its window from the fight’s start); below, who dealt it and with what.', ru: 'За ротацию и в секунду (у нюка — за его окно с начала боя); ниже — кто и чем его нанёс.' },
      go: { label: { en: 'Compare a variant', ru: 'Сравнить вариант' }, click: '.results .actions .ghost' },
    },
    {
      at: ['.result-bar'], only: 'narrow',
      title: { en: 'Team damage', ru: 'Урон отряда' },
      text: { en: 'Per rotation, always at the bottom of the screen.', ru: 'За ротацию, всегда внизу экрана.' },
      go: { label: { en: 'Details', ru: 'Подробнее' }, click: '.result-bar' },
    },
    {
      at: ['.rot-timeline'], only: 'wide',
      title: { en: 'Rotation', ru: 'Ротация' },
      text: { en: 'Every hit and buff on a time scale. Buff windows can be dragged.', ru: 'Каждый удар и бафф на шкале времени. Окна баффов можно двигать.' },
    },
    {
      scope: '.tlp', at: ['.tlp-heads', '.tlp-ruler'], only: 'narrow',
      title: { en: 'Rotation', ru: 'Ротация' },
      text: { en: 'Hits and buffs second by second; the panel below reads out the moment picked on the ruler.', ru: 'Удары и баффы по секундам; панель снизу показывает момент, выбранный на шкале.' },
    },
    {
      scope: '.gcsim-panel', at: ['.actions-head', '.actions-edit', '.row'], only: 'wide',
      title: { en: 'Action order', ru: 'Порядок действий' },
      text: { en: 'A character is picked by portrait, then their actions go one after another into the dashed slot at the end. Each action’s time, cancels and pauses show before a run; gcsim lays them out frame by frame, Nukvah’s own engine computes the damage.', ru: 'Персонаж выбирается портретом, его действия встают подряд в пунктирную ячейку в конце. Время каждого действия, отмены и паузы видны до запуска; gcsim раскладывает их по кадрам, урон считает собственный движок Nukvah.' },
      go: { label: { en: 'Run', ru: 'Запустить' }, click: '.gcsim-panel .row .primary' },
    },
    {
      // (the phone's action list is long: the frame goes round the picker, where actions are added, and the button)
      scope: '.gcsim-panel', at: ['.act-picker'], only: 'narrow',
      title: { en: 'Action order', ru: 'Порядок действий' },
      text: { en: 'A character is picked by portrait, then their actions go into the dashed slot at the end of the list; gcsim lays them out frame by frame, Nukvah’s own engine computes the damage.', ru: 'Персонаж выбирается портретом, его действия встают в пунктирную ячейку в конце списка; gcsim раскладывает их по кадрам, урон считает собственный движок Nukvah.' },
      go: { label: { en: 'Run', ru: 'Запустить' }, click: '.gcsim-panel .row .primary' },
    },
    {
      // (Max, 6 Dec 2026: Share gives a choice between the team's picture and its link)
      at: ['.share-btn'],
      title: { en: 'Share', ru: 'Поделиться' },
      text: { en: 'A link to this team, or a picture: damage, builds, damage chart, rotation and a QR code that opens the team here.', ru: 'Ссылка на этот отряд или картинка: урон, сборки, график урона, ротация и QR-код, который открывает отряд здесь.' },
      go: { label: { en: 'Share', ru: 'Поделиться' }, click: '.share-btn' },
    },
    {
      at: ['.main-nav'],
      title: { en: 'Sections', ru: 'Разделы' },
      text: { en: 'Alchemy: one hit in detail. Allogenes: characters and gear from an account. Atlas: everything in the game.', ru: 'Алхимия — один удар во всех деталях. Аллогены — персонажи и снаряжение с аккаунта. Атлас — всё из игры.' },
      go: { label: { en: 'Open Allogenes', ru: 'Открыть Аллогены' }, href: '#/library' },
    },
  ],
  alchemy: [
    {
      scope: '.alch-left', at: ['.acard-title', '.acard-head', '.acard-body > .acard-level'], only: 'wide',
      title: { en: 'Character', ru: 'Персонаж' },
      text: { en: 'One character with their level, weapon and artifacts; their stats count everything below.', ru: 'Один персонаж: уровень, оружие, артефакты; статы учитывают всё, что ниже.' },
      go: { label: { en: 'Change', ru: 'Сменить' }, click: '.alch-left .alch-swap' },
    },
    {
      at: ['.alch-duel'], only: 'narrow',
      title: { en: 'Character and enemy', ru: 'Персонаж и противник' },
      text: { en: 'A tap on either opens all its settings.', ru: 'Тап по любому открывает все его настройки.' },
      go: { label: { en: 'Open the character', ru: 'Открыть персонажа' }, click: '.alch-duel .duel-card.char' },
    },
    {
      at: ['.alch-talent-head', '.alch-rows > li:nth-child(-n+3)'],
      title: { en: 'Hits', ru: 'Удары' },
      text: { en: 'Each hit without a crit, with one, and the gain. A row opens its formula.', ru: 'Каждый удар без крита, с критом и прирост. Строка раскрывает формулу.' },
      go: { label: { en: 'Show a formula', ru: 'Показать формулу' }, click: '.alch-rows > li.alch-row' },
    },
    {
      at: ['.alch-auras'],
      title: { en: 'Reactions', ru: 'Реакции' },
      text: { en: 'The enemy’s aura: amplifying reactions and Quicken go straight into the hits.', ru: 'Аура на враге: усиливающие реакции и бонусы катализа сразу в ударах.' },
    },
    {
      at: ['.alch-mods-col'], only: 'wide',
      title: { en: 'Modifiers', ru: 'Модификаторы' },
      text: { en: 'An ally, a set or a weapon with its buffs, each switched on and off with a tap.', ru: 'Союзник, сет или оружие со своими баффами; каждый включается одним нажатием.' },
      go: { label: { en: 'Add an ally', ru: 'Добавить союзника' }, click: '.alch-add > button' },
    },
    {
      at: ['.alch-views'], only: 'narrow',
      title: { en: 'Modifiers', ru: 'Модификаторы' },
      text: { en: 'Allies, sets and weapons with their buffs, each switched on and off with a tap.', ru: 'Союзники, сеты и оружие со своими баффами; каждый включается одним нажатием.' },
      go: { label: { en: 'Open', ru: 'Открыть' }, click: '.alch-views button:last-child' },
    },
    {
      scope: '.alch-right', at: ['.acard-title', '.acard-head'], only: 'wide',
      title: { en: 'Enemy', ru: 'Противник' },
      text: { en: 'Any enemy from the game, with its level and resistances.', ru: 'Любой противник из игры, с уровнем и сопротивлениями.' },
      go: { label: { en: 'Change', ru: 'Сменить' }, click: '.alch-right .alch-swap' },
    },
  ],
  library: [
    {
      at: ['.lib-io'], only: 'wide',
      title: { en: 'Account', ru: 'Аккаунт' },
      text: { en: 'From a GOOD file, the in-game showcase by UID, Akasha or a GO database.', ru: 'Из файла GOOD, витрины в игре по UID, Akasha или базы GO.' },
      go: { label: { en: 'By UID', ru: 'По UID' }, click: '.lib-io .lib-enka' },
    },
    {
      at: ['.lib-io-btn'], only: 'narrow',
      title: { en: 'Account', ru: 'Аккаунт' },
      text: { en: 'From a GOOD file, the in-game showcase by UID, Akasha or a GO database.', ru: 'Из файла GOOD, витрины в игре по UID, Akasha или базы GO.' },
      go: { label: { en: 'Import', ru: 'Импортировать' }, click: '.lib-io-btn' },
    },
    {
      at: ['.page-bar .page-tabs'],
      title: { en: 'Library', ru: 'Библиотека' },
      text: { en: 'Characters, weapons and artifacts as in the game; builds and teams go to the calculator.', ru: 'Персонажи, оружие и артефакты как в игре; сборки и отряды уходят в калькулятор.' },
    },
    {
      // (on the Builds tab, when a character has two builds or more)
      scope: '.build-list li:has(.lib-compare)', at: ['.lib-compare'],
      title: { en: 'Builds compared', ru: 'Сравнение сборок' },
      text: { en: 'All builds of one character by damage, in percent of the best.', ru: 'Все сборки одного персонажа по урону, в процентах от лучшей.' },
      go: { label: { en: 'Compare', ru: 'Сравнить' }, click: '.build-list .lib-compare' },
    },
    {
      at: ['.lib-io .lib-transfer'], only: 'wide',
      title: { en: 'Another device', ru: 'Другое устройство' },
      text: { en: 'The whole library on another phone or PC by a short code, no file.', ru: 'Вся библиотека на другом телефоне или ПК по короткому коду, без файла.' },
      go: { label: { en: 'Transfer', ru: 'Перенести' }, click: '.lib-io .lib-transfer' },
    },
  ],
  atlas: [
    {
      at: ['.atlas-filter'],
      title: { en: 'Atlas', ru: 'Атлас' },
      text: { en: 'Every weapon, set and character in the game: search, filters, newest first.', ru: 'Всё оружие, сеты и персонажи игры: поиск, фильтры, новинки сверху.' },
      go: { label: { en: 'Search', ru: 'Искать' }, click: '.atlas-filter input' },
    },
    {
      at: ['.atlas-side .acard-title'],
      title: { en: 'Compare', ru: 'Сравнение' },
      text: { en: 'A second one of the same kind beside this one.', ru: 'Второй предмет того же вида рядом с этим.' },
      go: { label: { en: 'Compare', ru: 'Сравнить' }, click: '.atlas-side .acard-action' },
    },
  ],
}
