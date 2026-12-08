// The bots' commands with their descriptions, RU and EN: Discord's slash commands and Telegram's command menu.
export const COMMANDS = [
  { name: 'help', en: 'What the bot does and how to send data', ru: 'Что умеет бот и как отправить данные' },
  { name: 'import', en: 'Take the data sent from the site by its code', ru: 'Забрать данные, отправленные с сайта, по коду', code: true },
  { name: 'me', en: 'What the bot keeps for this profile', ru: 'Что бот хранит в профиле' },
  { name: 'export', en: 'The stored copy of the data as a file', ru: 'Копия данных файлом' },
  { name: 'undo', en: 'Bring back the previous copy (7 days)', ru: 'Вернуть прошлую копию (7 дней)' },
  { name: 'unlink', en: 'Unlink a device', ru: 'Отвязать устройство' },
  { name: 'forget', en: 'Delete the profile and everything in it', ru: 'Удалить профиль и всё, что в нём' },
]
