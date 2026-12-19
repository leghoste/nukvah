"""Weapons and sets Genshin Optimizer has no sheet for yet, written by hand as the same formula trees (manual.json).

Each tree follows the game text of its item (Snap.Metadata, see tools/import-snap.py) and GO's way of writing the same
kind of effect in a neighbouring item (named on each). build.py adds them to gear.json for keys GO lacks; this script
also merges them into the current gear.json, so a new item works without a full rebuild:

    python -X utf8 tools/go-gear/manual.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
GEAR = os.path.join(HERE, '..', '..', 'web', 'src', 'data', 'gear.json')


def c(v):
    return {'op': 'const', 'v': v}


def read(*p):
    return {'op': 'read', 'p': list(p)}


def ref(*vals):
    return {'op': 'subscript', 'o': [read('weapon', 'refinement')], 'l': [-1, *vals]}


def match(a, b, then, other=None):
    return {'op': 'match', 'o': [a, b, then, other if other is not None else c(0)]}


def add(*o):
    return {'op': 'add', 'o': list(o)}


def mul(*o):
    return {'op': 'mul', 'o': list(o)}


def on(item, cid, then):
    return match(read('conditional', item, cid), c('on'), then)


def pieces(item, n, then):
    return {'op': 'threshold', 'o': [read('artSet', item), c(n), then, c(0)]}


def active_only(then):
    """for the active party member only (GO's Angelos Heptades / Thrilling Tales pattern)"""
    return match(read('activeCharKey'), read('target', 'charKey'), then)


def cond(cid, en, ru, trigger, dur=None, team=False, **extra):
    out = {'id': cid, 'states': ['on'], 'labels': None, 'name': {'en': en, 'ru': ru}, 'team': team, 'trigger': trigger}
    if dur is not None:
        out['dur'] = dur
    out.update(extra)
    return out


def both_stellar(suffix, v):
    """Stellar Glimmer = Stellar-Conduct and Stellar Swirl (engine keys stellarconduct_*, stellarswirl_*)"""
    return {f'stellarconduct_{suffix}': v, f'stellarswirl_{suffix}': v}


W, S = {}, {}

# Silverdawn (Anastasya's): 6s after Skill or Burst ATK +40-88% and Stellar Glimmer CRIT DMG +40-88%; +3s per Stellar
# Glimmer reaction or Stellar Glimmer hit, up to 8 times (as GO's A Thousand Blazing Suns: dur, extend, extendMax). The
# Energy it restores is not modelled (no stat).
_sd = ref(0.4, 0.52, 0.64, 0.76, 0.88)
W['Silverdawn'] = {
    'self': {'atk_': on('Silverdawn', 'bequest', _sd), **both_stellar('critDMG_', on('Silverdawn', 'bequest', _sd))},
    'conds': [cond('bequest', "White Crown's Bequest (after Elemental Skill or Burst)", 'Дар Белого венца (после навыка или взрыва)',
                   'skillOrBurst', 6, extend=3, extendMax=24)],
}

# Torrents of Spring (Danica's): ATK +16-32% always; Attendant's Measure for 15s once her Electro attacks hit: the active
# member's Stellar-Conduct DMG +20-40%; while it lasts, her hits that trigger or deal Stellar-Conduct add ATK +16-32% for
# her and Stellar-Conduct DMG +20-40% for the active member (both from off-field too)
_ta, _tsc = ref(0.16, 0.2, 0.24, 0.28, 0.32), ref(0.2, 0.25, 0.3, 0.35, 0.4)
W['TorrentsOfSpring'] = {
    'self': {'atk_': add(_ta, on('TorrentsOfSpring', 'enhanced', _ta))},
    'team': {'stellarconduct_dmg_': active_only(add(on('TorrentsOfSpring', 'measure', _tsc),
                                                     match(read('conditional', 'TorrentsOfSpring', 'measure'), c('on'), on('TorrentsOfSpring', 'enhanced', _tsc))))},
    'conds': [cond('measure', "Attendant's Measure (after her Electro attacks hit)", 'Мера служанки (после попадания её Электро атак)', 'hit', 15, team=True),
              cond('enhanced', 'Measure enhanced (her hit triggered or dealt Stellar-Conduct)', 'Мера усилена (её удар вызвал Звёздный проводник или нанёс его урон)', 'hit', 15, team=True)],
}

# Blazing Lionfang (4-star, 7.3 Natlan event): after 5s off-field ATK +20-40% (Revitalizing Spark, ends 10s after coming
# on-field); coming on-field in combat deals 280-560% ATK AoE DMG once per 14s. The game text names no element: Physical,
# as the game's other weapon "AoE DMG" procs (GO's Prototype Archaic, Aquila Favonia).
W['BlazingLionfang'] = {
    'self': {'atk_': on('BlazingLionfang', 'spark', ref(0.2, 0.25, 0.3, 0.35, 0.4))},
    'conds': [cond('spark', 'Revitalizing Spark (off-field for 5s, up to 10s on-field)', 'Оживляющая искра (5 с вне поля, до 10 с на поле)', 'offField', 10)],
    'procs': [{'name': 'dmgAoe', 'base': mul(ref(2.8, 3.5, 4.2, 4.9, 5.6), read('total', 'atk')), 'move': 'elemental', 'ele': 'physical'}],
}

# Epochal Advent: 2pc ATK +18%; 4pc with a Starspark (gained on Skill, Burst or Normal Attack, max 2, one lost per 3s
# on-field) Cryo DMG CRIT Rate +20%, +20% more on Stellar Glimmer DMG. The engine's Stellar hits read <element>_critRate_
# too, so the Cryo part reaches them; the extra +20% goes to the holder's Stellar keys only when the holder is Cryo (her
# Stellar Glimmer DMG is then Cryo DMG; an Electro holder's is not).
_ea = pieces('EpochalAdvent', 4, on('EpochalAdvent', 'radiance', c(0.2)))
S['EpochalAdvent'] = {
    'self': {'atk_': pieces('EpochalAdvent', 2, c(0.18)), 'cryo_critRate_': _ea,
             **both_stellar('critRate_', match(read('charEle'), c('cryo'), _ea))},
    'conds': [cond('radiance', 'Undying Radiance (holding a Starspark)', 'Вечное сияние (есть Звёздная искра)', 'state')],
}

# Empyrean Sojourn: 2pc Energy Recharge +20%; 4pc Skill and Burst DMG +25% (the text promises more "once the Xiao Lanterns
# rise", a later version)
S['EmpyreanSojourn'] = {
    'self': {'enerRech_': pieces('EmpyreanSojourn', 2, c(0.2)), 'skill_dmg_': pieces('EmpyreanSojourn', 4, c(0.25)),
             'burst_dmg_': pieces('EmpyreanSojourn', 4, c(0.25))},
}

MANUAL = {'weapons': W, 'sets': S}

if __name__ == '__main__':
    json.dump(MANUAL, open(os.path.join(HERE, 'manual.json'), 'w', encoding='utf-8', newline='\n'), separators=(',', ':'), ensure_ascii=False, indent=None)
    gear = json.load(open(GEAR, encoding='utf-8'))
    for kind in ('weapons', 'sets'):
        for k, v in MANUAL[kind].items():
            gear[kind][k] = v
    json.dump(gear, open(GEAR, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'), ensure_ascii=False)
    print('manual weapons', ', '.join(W), '| sets', ', '.join(S))
