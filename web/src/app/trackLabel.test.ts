import { describe, expect, it } from 'vitest'
import { tidyText, trackLabel } from './trackLabel'

describe('trackLabel', () => {
  it('drops a condition that repeats the buff', () => {
    expect(trackLabel('A4: защита +20% после Вспышки Ночного духа', 'После Вспышки Ночного духа (15 с)')).toBe('A4: защита +20% после Вспышки Ночного духа')
    expect(trackLabel('A4: DEF +20% after Nightsoul Burst', 'After a Nightsoul Burst (15s)')).toBe('A4: DEF +20% after Nightsoul Burst')
    expect(trackLabel('Взрыв активен', 'Взрыв активен (15 с)')).toBe('Взрыв активен')
  })
  it('drops a bare count', () => {
    expect(trackLabel('A1: стаки шанса крита', 'Стаки')).toBe('A1: стаки шанса крита')
    expect(trackLabel('Мрачное сердце: защита +30% за стак', 'Стаки')).toBe('Мрачное сердце: защита +30% за стак')
    expect(trackLabel('Universal Revelry: DMG per Fanfare', 'Fanfare points')).toBe('Universal Revelry: DMG per Fanfare')
  })
  it('keeps a condition that says something new', () => {
    expect(trackLabel('A1: урон обычных и в падении +30%', 'В Благословении Ночного духа')).toBe('A1: урон обычных и в падении +30%: В Благословении Ночного духа')
    expect(trackLabel('A4: урон активного от боевого духа', 'Секунд после взрыва')).toBe('A4: урон активного от боевого духа: Секунд после взрыва')
  })
  it('leaves out a piece count and a length the bar shows', () => {
    expect(trackLabel('Свиток героя сожжённого города', 'После Гео реакции в Благословении Ночного духа (4 шт., 20 с)')).toBe('Свиток героя сожжённого города: После Гео реакции в Благословении Ночного духа')
    expect(trackLabel('Scroll of the Hero of Cinder City', 'After a Geo reaction (4pc, 15s)')).toBe('Scroll of the Hero of Cinder City: After a Geo reaction')
    expect(trackLabel('C1: урон', 'Враг поражён (7 с)')).toBe('C1: урон: Враг поражён')
    expect(trackLabel('C6: урон', 'Врагов рядом (4 — четыре и больше)')).toBe('C6: урон: Врагов рядом (4 — четыре и больше)')
  })
  it('tidies spacing and a trailing comma', () => {
    expect(tidyText('После  Рассеивания Гидро,')).toBe('После Рассеивания Гидро')
  })
})
