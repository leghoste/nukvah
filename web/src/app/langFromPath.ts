// /ru/ and /en/ are the same app under a language address for search engines (seoPages.ts): the address picks the UI
// language and keeps it for the next visit, as the RU/EN switch does.
const m = /\/(ru|en)\/?$/.exec(location.pathname)
if (m) {
  localStorage.setItem('lang', m[1])
  document.documentElement.lang = m[1]
}
