// The bot's words, RU and EN. Written impersonally, as the site's UI (no «ты», no imperatives in RU).
// Markup: **bold**, `code`, [label](url) and newlines; discord.js leaves it as Markdown, telegram.js turns it into HTML.

/** the player's language from the client's: Russian for ru, English otherwise */
export const langOf = (code) => (String(code ?? '').toLowerCase().startsWith('ru') ? 'ru' : 'en')

const T = {
  ru: {
    howToSend: 'На сайте: Аллогены → «Перенести данные» → «В бота».',
    help: (p, legal) => [
      `**Nukvah** показывает в ${p === 'discord' ? 'Discord' : 'Telegram'} отряды и сборки из данных, отправленных с сайта.`,
      '',
      '**Как отправить данные**',
      'На сайте: Аллогены → «Перенести данные» → «В бота». ' + (p === 'discord'
        ? 'Сайт покажет код для команды `/import`.'
        : 'Бот откроется сам, останется нажать «Start».'),
      'После первой отправки то же устройство обновляет данные одной кнопкой «Обновить в боте».',
      '',
      '**Команды**',
      '`/me`: что хранится',
      '`/export`: копия данных файлом',
      '`/undo`: вернуть прошлую копию',
      '`/unlink`: отвязать устройство',
      '`/forget`: удалить всё',
      '',
      `Бот хранит ID аккаунта, привязанные устройства и присланную копию данных, пока профиль не удалён. [Подробнее](${legal})`,
    ].join('\n'),
    empty: 'Здесь пока пусто. Данные отправляются с сайта: Аллогены → «Перенести данные» → «В бота».',
    badCode: 'Это не похоже на код: нужны 8 символов вида ABCD-EFGH.',
    noCode: 'Код не найден. Он действует 10 минут и срабатывает один раз; новый код можно получить на сайте.',
    tooMany: 'Слишком много попыток. Можно повторить через 10 минут.',
    got: (c) => `**Данные получены.** ${counts(c, 'ru')}`,
    gotFirst: (legal) => `Профиль создан. Бот хранит присланную копию, пока профиль не удалён (\`/forget\`). [Подробнее](${legal})`,
    joined: 'Этот аккаунт добавлен к профилю, куда уже отправляло это устройство: одна отправка теперь обновляет оба мессенджера.',
    moved: 'Это устройство раньше отправляло данные в другой профиль, теперь оно привязано к этому.',
    remembered: 'Устройство запомнено: дальше хватит кнопки «Обновить в боте» на сайте.',
    profile: '**Профиль Nukvah**',
    dataFrom: (when, site) => `Данные от ${when}, Nukvah ${site}`,
    accounts: 'Аккаунты',
    devices: 'Устройства',
    noDevices: 'Устройств нет: следующая отправка будет по коду.',
    sentOn: (when) => `отправка ${when}`,
    previous: (when, until) => `Прошлая копия от ${when}, вернуть её можно до ${until} командой \`/undo\`.`,
    exportText: 'Копия данных, как её отправил сайт (JSON в gzip).',
    noPrevious: 'Прошлой копии нет: её хранят 7 дней после новой отправки.',
    undone: (c) => `**Прошлая копия возвращена.** ${counts(c, 'ru')}`,
    unlinkPick: 'Какое устройство отвязать? Отвязанное отправляет данные только по коду.',
    unlinked: (label) => `Устройство «${label}» отвязано.`,
    unlinkGone: 'Этого устройства в профиле уже нет.',
    forgetAsk: 'Удалить профиль целиком: аккаунты, устройства и все копии данных? Вернуть их будет нельзя.',
    forgetYes: 'Удалить всё',
    cancel: 'Отмена',
    forgotten: 'Профиль удалён. Здесь больше ничего не хранится.',
    kept: 'Ничего не удалено.',
    unknownDevice: 'устройство',
    privateOnly: 'Бот работает только в личных сообщениях.',
    unknown: 'Такой команды нет. Список команд: /help',
  },
  en: {
    howToSend: 'On the site: Allogenes → "Transfer data" → "To the bot".',
    help: (p, legal) => [
      `**Nukvah** shows your teams and builds on ${p === 'discord' ? 'Discord' : 'Telegram'}, from the data sent from the site.`,
      '',
      '**Sending data**',
      'On the site: Allogenes → "Transfer data" → "To the bot". ' + (p === 'discord'
        ? 'The site shows a code for the `/import` command.'
        : 'The bot opens by itself; then press "Start".'),
      'After the first time, the same device updates the data with one button, "Update in the bot".',
      '',
      '**Commands**',
      '`/me`: what is stored',
      '`/export`: a copy of the data as a file',
      '`/undo`: bring back the previous copy',
      '`/unlink`: unlink a device',
      '`/forget`: delete everything',
      '',
      `The bot keeps the account ID, linked devices and the copy of the data sent, until the profile is deleted. [Details](${legal})`,
    ].join('\n'),
    empty: 'Nothing here yet. Data is sent from the site: Allogenes → "Transfer data" → "To the bot".',
    badCode: 'That does not look like a code: it is 8 characters, like ABCD-EFGH.',
    noCode: 'Code not found. A code works once and for 10 minutes; the site makes a new one.',
    tooMany: 'Too many tries. Try again in 10 minutes.',
    got: (c) => `**Data received.** ${counts(c, 'en')}`,
    gotFirst: (legal) => `Profile created. The bot keeps the copy it got until the profile is deleted (\`/forget\`). [Details](${legal})`,
    joined: 'This account joined the profile this device already sends to: one push now updates both messengers.',
    moved: 'This device used to send to another profile; now it is linked to this one.',
    remembered: 'Device remembered: from now on the "Update in the bot" button on the site is enough.',
    profile: '**Nukvah profile**',
    dataFrom: (when, site) => `Data from ${when}, Nukvah ${site}`,
    accounts: 'Accounts',
    devices: 'Devices',
    noDevices: 'No devices: the next push goes by code.',
    sentOn: (when) => `sent ${when}`,
    previous: (when, until) => `Previous copy from ${when}; \`/undo\` brings it back until ${until}.`,
    exportText: 'The copy of the data as the site sent it (gzipped JSON).',
    noPrevious: 'No previous copy: it is kept for 7 days after a new push.',
    undone: (c) => `**Previous copy is back.** ${counts(c, 'en')}`,
    unlinkPick: 'Which device to unlink? An unlinked device sends data by code only.',
    unlinked: (label) => `Device "${label}" unlinked.`,
    unlinkGone: 'That device is no longer in the profile.',
    forgetAsk: 'Delete the whole profile: accounts, devices and all copies of the data? This cannot be undone.',
    forgetYes: 'Delete everything',
    cancel: 'Cancel',
    forgotten: 'Profile deleted. Nothing is stored here any more.',
    kept: 'Nothing was deleted.',
    unknownDevice: 'device',
    privateOnly: 'The bot works in private messages only.',
    unknown: 'No such command. The list: /help',
  },
}

const COUNT_NAMES = {
  ru: { chars: 'Персонажи', weapons: 'Оружие', arts: 'Артефакты', builds: 'Сборки', teams: 'Отряды' },
  en: { chars: 'Characters', weapons: 'Weapons', arts: 'Artifacts', builds: 'Builds', teams: 'Teams' },
}
/** counts as the site's transfer window names them (a label and a number: no plural forms to get wrong) */
export function counts(c, lang) {
  const names = COUNT_NAMES[lang]
  return Object.entries(names).map(([k, w]) => `${w} ${Number(c?.[k]) || 0}`).join(' · ')
}

export const t = (lang) => T[lang] ?? T.en
