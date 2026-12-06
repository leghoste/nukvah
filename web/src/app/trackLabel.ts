// A condition's name on the rotation timeline (Max, 2026-12-06: "polish the labels"). The picker shows a buff and the
// condition it waits for ("A4: DEF +20% after a Nightsoul Burst: After a Nightsoul Burst (15s)"); on the timeline the
// bar itself is that condition, so the buff's name is enough unless the condition says something the name does not.

/** words that carry no meaning of their own here: a condition made only of these and the buff's own words repeats it */
const FILLER = new Set([
  'и', 'или', 'в', 'во', 'на', 'с', 'со', 'по', 'от', 'за', 'до', 'у', 'к', 'из', 'под', 'после', 'при', 'есть', 'это',
  'активен', 'активна', 'активно', 'активны', 'стаки', 'стаков', 'стак', 'очки', 'очков', 'шт', 'процент', 'состояние',
  'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'by', 'with', 'after', 'while', 'during', 'is', 'are', 'has', 'have',
  'and', 'or', 'active', 'stacks', 'stack', 'points', 'pc', 's', 'percent', 'percentage', 'state',
])

const words = (s: string) => s.toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.has(w) && !/^\d+$/.test(w))

/** the same word in another form: "стак" and "стаки", "лунном" and "лунных", "enemy" and "enemies" */
const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 ? a.slice(0, 4) === b.slice(0, 4) : Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)))

/** doubled spaces, a trailing comma */
export const tidyText = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/[,;:]+$/, '').trim()

/** `buff` the buff's name, `cond` the condition's own words (without the buff's name in front) */
export function trackLabel(buff: string, cond: string): string {
  const head = tidyText(buff), tail = tidyText(cond)
  if (!tail) return head
  if (!head) return tail
  const own = words(head)
  // the condition without its duration ("(15 s)"): the bar shows how long it lasts
  const says = words(tail.replace(/\s*\([^()]*\)\s*$/, ''))
  return says.every((w) => own.some((h) => same(w, h))) ? head : `${head}: ${tail.replace(TIMING, '')}`
}

/** a trailing "(15 с)", "(4 шт., 20 с)", "(4pc, 15s)": the set's piece count and the length the bar already shows */
const TIMING = /\s*\((?:\d+\s*(?:шт\.?|pc),?\s*)?(?:\d+(?:[.,]\d+)?\s*(?:с|s))?\)$/
