import { describe, expect, it } from 'vitest'
import { kqmRu } from './kqmRu'
import guides from '../data/kqmGuides.json'

describe('kqmRu', () => {
  it('uses the game\'s names for reactions and joins the parts of a heading', () => {
    expect(kqmRu('Hyperbloom and Burgeon')).toBe('Гиперблум и Цветение')
    expect(kqmRu('Vaporize / Melt')).toBe('Пар / Таяние')
    expect(kqmRu('Freeze & Mono Cryo')).toBe('Заморозка и Моно Крио')
    expect(kqmRu('Lunar-Charged')).toBe('Лунный заряд')
  })
  it('translates the recurring groups, roles and template slots', () => {
    expect(kqmRu('General Recommendations')).toBe('Общие рекомендации')
    expect(kqmRu('Other Swords')).toBe('Другие мечи')
    expect(kqmRu('Hydro Units')).toBe('Гидро')
    expect(kqmRu('Off-Field Support')).toBe('Поддержка вне поля')
    expect(kqmRu('Pyro DPS')).toBe('Пиро DPS')
    expect(kqmRu('Flex')).toBe('Флекс')
  })
  it('leaves a heading alone when a part of it is unknown', () => {
    expect(kqmRu('Bunny Bomber (C4+)')).toBeUndefined()
    expect(kqmRu('Klee Overload (“Kloverload”)')).toBeUndefined()
    expect(kqmRu('Melt Charged Shot')).toBeUndefined()
  })
  it('says the names of the community the way Russian players do', () => {
    expect(kqmRu('Quickbloom')).toBe('Квикблум')
    expect(kqmRu('Hyperbloom / Quickbloom')).toBe('Гиперблум / Квикблум')
    expect(kqmRu('Sunfire and Melt')).toBe('Санфайер и Таяние')
    expect(kqmRu('Nilou Bloom')).toBe('Нилу Блум')
    expect(kqmRu('Anemo Overvape (“Soup”)')).toBe('Анемо Овервейп («Суп»)')
    expect(kqmRu('DMC')).toBe('Дендро ГГ')
    expect(kqmRu('Double Anemo + Double Pyro/Hydro/Electro/Cryo')).toBe('Два Анемо + Два Пиро/Гидро/Электро/Крио')
    expect(kqmRu('PHEC Flex')).toBe('ПГЭК флекс')
    expect(kqmRu('Electro-Charged (“Taser”)')).toBe('Заряжен («Тайзер»)')
    expect(kqmRu('Pyro Enabler')).toBe('Пиро энейблер')
    expect(kqmRu('Hydro Applier')).toBe('Гидро аппликатор')
    expect(kqmRu('Pure Healer')).toBe('Хилер')
  })
  it('covers most of the headings the guides actually use', () => {
    const chars = (guides as unknown as { chars: Record<string, { weapons: { group?: string; build?: string }[]; sets: { group?: string }[]; teams: { archetype?: string }[]; teammates: { group?: string }[] }> }).chars
    const all = Object.values(chars).flatMap((c) => [...c.weapons.flatMap((r) => [r.group, r.build]), ...c.sets.map((r) => r.group), ...c.teams.map((t) => t.archetype), ...c.teammates.map((m) => m.group)]).filter(Boolean) as string[]
    const known = all.filter((h) => kqmRu(h)).length
    expect(known / all.length).toBeGreaterThan(0.6)
  })
})
