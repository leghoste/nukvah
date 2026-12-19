"""Characters, weapons and artifact sets that Genshin Optimizer does not have yet, from Snap.Metadata.

Snap.Metadata (github.com/DGP-Studio/Snap.Metadata, MIT, (c) DGP Studio) is the game data of the Snap Hutao app, taken
from the game's own tables: talent multipliers, base stats and curves, ascension, texts in English and Russian. This
script writes the same shapes tools/import-go.mjs writes, for the keys in ITEMS that web/src/data lacks; once GO has an
item, import-go.mjs takes it over and this script leaves it alone. Run it after import-go.mjs:

    git clone --depth 1 --filter=blob:none --no-checkout https://github.com/DGP-Studio/Snap.Metadata.git .cache/snap
    git -C .cache/snap checkout HEAD -- Genshin/EN Genshin/RU
    python -X utf8 tools/import-snap.py [.cache/snap]

What the game tables do not hold as numbers (the passives' and constellations' values) is in PASSIVES below, read off
the game text of the same version; tools/data-audit can check them against GO once GO has the characters.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SNAP = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '.cache', 'snap')
DATA = os.path.join(ROOT, 'web', 'src', 'data')

# 7.3 (live 16 Dec 2026)
ITEMS = {
    'chars': {'Anastasya': 10000149, 'Danica': 10000147},
    'weapons': {'Silverdawn': 15517, 'TorrentsOfSpring': 12517, 'BlazingLionfang': 12438},
    'sets': {'EpochalAdvent': 15049, 'EmpyreanSojourn': 15050},
}
# which talent C3 and C5 raise (game text of the constellations)
BOOSTS = {'Anastasya': {'c3': 'burst', 'c5': 'skill'}, 'Danica': {'c3': 'burst', 'c5': 'skill'}}
REGION = {'Anastasya': None, 'Danica': None}

# Passive and constellation values as numbers, from the game text (GO's skillParam layout: passives as [[v], [v]],
# constellations as flat lists). Each list is commented with what its entries are.
PASSIVES = {
    'Anastasya': {
        # A1 Accolades: party CRIT DMG +12% for 20s after her Skill; a Sealed member's share returns 8s after the Seal ends
        'passive1': [[0.12], [20], [8]],
        # A4: Stellar Swirl's base reaction multiplier +10%
        'passive2': [[0.1]],
        # Stellar Jubilee: party Stellar-Conduct and Stellar Swirl base DMG +0.7% per 100 ATK, max 14%
        'passive3': [[0.007], [0.14]],
        'passive': [],
        # C1: Accolades also give Cryo members ATK +15%, others EM +60; split Accolades give 300% when she is Sealed
        'constellation1': [0.15, 60, 3],
        # C2: Love: party Stellar Glimmer CRIT DMG +50% for 30s; Honor: her Normal Attacks, Evernight and Doom x1.3 for
        # 15s; party Stellar Glimmer DMG elevated 5%
        'constellation2': [0.5, 30, 1.3, 15, 0.05],
        'constellation3': [],
        # C4: Accolades x1.3
        'constellation4': [1.3],
        'constellation5': [],
        # C6: Love: Triumph at 200%, party Stellar Glimmer elevated 10%; Honor: Doom's third attack at 250%, her own
        # Stellar Glimmer elevated 20%; 30s, once every 15s
        'constellation6': [2, 0.1, 2.5, 0.2, 30, 15],
    },
    'Danica': {
        # A1: Storm Anchor: Electro RES -15%; in Radiance: Stellar-Conduct, Electro -15% more and Cryo -30%
        'passive1': [[0.15], [0.15], [0.3]],
        # A4: after Will to Purge ATK SPD +20% and +25 Will to Cleanse per hit (3 stacks); after Will to Protect ATK +20%
        'passive2': [[0.2], [25], [3], [0.2]],
        # Stellar Jubilee: party Stellar-Conduct base DMG +0.7% per 100 ATK, max 14%
        'passive3': [[0.007], [0.14]],
        'passive': [],
        # C1: 20 Energy on Will to Purge / Will to Protect (once per 14s); Burst enhancements x2.2 (Cleaner) / x2 (Royal Guard)
        'constellation1': [20, 14, 1.2, 1],
        # C2: Will to Protect on entering combat, then 6s of Cleansing Edict (Will to Purge at 150%); Storm Anchor gives
        # 10 Raise a Chorus stacks: +80% of her ATK to a Stellar-Conduct hit (Cleaner: up to 2 stacks, +500% of her ATK)
        'constellation2': [6, 1.5, 10, 0.8, 2, 5],
        'constellation3': [],
        # C4: 3 Energy to the others when the shielded active character deals Stellar-Conduct DMG (once per 3.5s)
        'constellation4': [3, 3.5],
        'constellation5': [],
        # C6: party Stellar-Conduct elevated 15% while the Anchor is out; Royal Guard: active member's Stellar-Conduct
        # DMG +10% per 1000 ATK (max 40%); Cleaner: Will to Purge CRIT Rate +2.5% and CRIT DMG +25% per 500 ATK (max 10%/100%)
        'constellation6': [0.15, 0.1, 0.4, 0.025, 0.25, 0.1, 1],
    },
}

WEAPON_TYPE = {1: 'sword', 11: 'claymore', 12: 'bow', 13: 'polearm', 10: 'catalyst'}
CHAR_CURVE = {21: 'GROW_CURVE_HP_S5', 31: 'GROW_CURVE_ATTACK_S5', 11: 'GROW_CURVE_HP_S4', 12: 'GROW_CURVE_ATTACK_S4'}
PROP = {1: 'hp', 4: 'atk', 7: 'def', 2: 'hp', 5: 'atk', 8: 'def', 3: 'hp_', 6: 'atk_', 9: 'def_', 20: 'critRate_', 22: 'critDMG_',
        23: 'enerRech_', 26: 'heal_', 28: 'eleMas', 30: 'physical_dmg_', 40: 'pyro_dmg_', 41: 'electro_dmg_', 42: 'hydro_dmg_',
        43: 'dendro_dmg_', 44: 'anemo_dmg_', 45: 'geo_dmg_', 46: 'cryo_dmg_'}
# the game's text colours: gold is a term (GO writes <strong>), the element colours are GO's element tags
COLOR = {'FFD780FF': 'strong', '99FFFFFF': 'cryo', 'FF9999FF': 'pyro', '80C0FFFF': 'hydro', 'FFACFFFF': 'electro',
         '80FFD7FF': 'anemo', 'FFE699FF': 'geo', '99FF88FF': 'dendro'}


def load(lang, *p):
    return json.load(open(os.path.join(SNAP, 'Genshin', lang, *p), encoding='utf-8'))


def clean(s, value_tag=None):
    """game markup -> GO markup: colours to <strong>/<element>, links and non-breaking-space codes out"""
    s = s.lstrip('#')
    s = s.replace('{NON_BREAK_SPACE}', '\u00a0')
    s = re.sub(r'\{LINK#[^}]*\}|\{/LINK\}', '', s)

    def col(m):
        tag = value_tag if (value_tag and m[1].upper() == '99FFFFFF') else COLOR.get(m[1].upper(), 'strong')
        return f'<{tag}>{m[2]}</{tag}>'
    s = re.sub(r'<color=#([0-9A-Fa-f]{8})>(.*?)</color>', col, s, flags=re.S)
    s = re.sub(r'<(?!/?(strong|i|pyro|hydro|electro|cryo|anemo|geo|dendro)>)[^>]+>', '', s)
    return s.replace('\\n', '\n').strip()


PARAM = re.compile(r'\{param(\d+):([A-Z0-9]+)\}')


def encode(fmt_desc):
    """'1-Hit DMG|{param3:F1P}×2' -> (label, GO encoding '{{2, percent(fixed: 1)}}%×2', [indices])"""
    label, enc = fmt_desc.split('|', 1)
    idx = []

    def rep(m):
        i, f = int(m[1]) - 1, m[2]
        idx.append((i, 'percent' if f.endswith('P') else 'fixed' if f.startswith('F') else 'flat'))
        if f.endswith('P'):
            return f'{{{{{i}, percent(fixed: {f[1]})}}}}%' if f.startswith('F') else f'{{{{{i}, percent}}}}%'
        if f.startswith('F'):
            return f'{{{{{i}, fixed(fixed: {f[1]})}}}}'
        return f'{{{{{i}}}}}'
    return label, PARAM.sub(rep, enc), idx


def talent(en, ru):
    """one talent: its name, its rows and the raw params (param index -> 15 levels)"""
    levels = en['Proud']['Parameters']
    params = [list(x) for x in zip(*[lv['Parameters'] for lv in levels])]
    rows = []
    for d_en, d_ru in zip(en['Proud']['Descriptions'], ru['Proud']['Descriptions']):
        label_en, enc, idx = encode(d_en)
        label_ru = d_ru.split('|', 1)[0]
        suffix = enc[enc.rfind('}}') + 2:]
        suffix = suffix[1:] if suffix.startswith('%') else suffix
        rows.append({'label': {'en': label_en, 'ru': label_ru}, 'encoding': enc, 'scaling': suffix.strip() or None,
                     'parts': [{'index': i, 'format': f, 'values': params[i]} for i, f in idx]})
    return {'name': {'en': en['Name'], 'ru': ru['Name']}, 'rows': rows}, params


def character(key, cid):
    en, ru = load('EN', 'Avatar', f'{cid}.json'), load('RU', 'Avatar', f'{cid}.json')
    promote = [p for p in load('EN', 'AvatarPromote.json') if p['Id'] == en['PromoteId']]
    promote.sort(key=lambda p: p['Level'])
    asc = {}
    for p in promote:
        for prop in p['AddProperties']:
            asc.setdefault(PROP[prop['Type']], []).append(prop['Value'])
    base = en['BaseValue']
    curves = {c['Type']: CHAR_CURVE[c['Value']] for c in en['GrowCurves']}
    sd_en, sd_ru = en['SkillDepot'], ru['SkillDepot']
    talents, sp = {}, {}
    for t, a, b in zip(['auto', 'skill', 'burst'], sd_en['Skills'] + [sd_en['EnergySkill']], sd_ru['Skills'] + [sd_ru['EnergySkill']]):
        talents[t], sp[t] = talent(a, b)
    keys = ['passive1', 'passive2', 'passive3', 'passive'] + [f'constellation{i}' for i in range(1, 7)]
    passives = {}
    for k, a, b in zip(keys, sd_en['Inherents'] + sd_en['Talents'], sd_ru['Inherents'] + sd_ru['Talents']):
        passives[k] = {'name': {'en': a['Name'], 'ru': b['Name']}, 'description': {'en': clean(a['Description']), 'ru': clean(b['Description'])}}
    sp.update(PASSIVES[key])
    sp['upgradeableSkills'] = []
    return {
        'key': key, 'name': {'en': en['Name'], 'ru': ru['Name']},
        'element': VISION[en['FetterInfo']['VisionBefore']],
        'region': REGION[key], 'weaponType': WEAPON_TYPE[en['Weapon']], 'rarity': en['Quality'],
        'lvlCurves': [{'key': 'hp', 'base': base['HpBase'], 'curve': curves[1]}, {'key': 'atk', 'base': base['AttackBase'], 'curve': curves[4]},
                      {'key': 'def', 'base': base['DefenseBase'], 'curve': curves[7]}],
        'ascensionBonus': asc, 'baseStats': {}, 'talents': talents, 'skillParam': sp, 'passives': passives,
    }


VISION = {'Cryo': 'cryo', 'Electro': 'electro', 'Pyro': 'pyro', 'Hydro': 'hydro', 'Anemo': 'anemo', 'Geo': 'geo', 'Dendro': 'dendro'}


def weapon(key, wid):
    en = next(w for w in load('EN', 'Weapon.json') if w['Id'] == wid)
    ru = next(w for w in load('RU', 'Weapon.json') if w['Id'] == wid)
    curves = []
    for g in en['GrowCurves']:
        kind = 'ATTACK' if g['Value'] // 1000 == 1 else 'CRITICAL'
        curves.append({'key': PROP[g['Type']], 'base': g['InitValue'], 'curve': f'GROW_CURVE_{kind}_{g["Value"] % 1000}'})
    promote = sorted((p for p in load('EN', 'WeaponPromote.json') if p['Id'] == en['PromoteId']), key=lambda p: p['Level'])
    asc = {'atk': [next(x['Value'] for x in p['AddProperties'] if x['Type'] == 4) for p in promote]}
    return {
        'key': key, 'name': {'en': en['Name'], 'ru': ru['Name']}, 'weaponType': WEAPON_TYPE[en['WeaponType']],
        'rarity': en['RankLevel'], 'lvlCurves': curves, 'ascensionBonus': asc, 'refinementBonus': REFINEMENT.get(key, {}),
        'passiveName': {'en': en['Affix']['Name'], 'ru': ru['Affix']['Name']},
        'passive': {l: [clean(d['Description'], 'cryo') for d in sorted(w['Affix']['Descriptions'], key=lambda d: d['Level'])] for l, w in (('en', en), ('ru', ru))},
    }


# unconditional stats of a passive, by refinement (GO's refinementBonus; index 0 unused)
REFINEMENT = {'TorrentsOfSpring': {'atk_': [-1, 0.16, 0.2, 0.24, 0.28, 0.32]}}


def artifact_set(key, sid):
    en = next(s for s in load('EN', 'ReliquarySet.json') if s['SetId'] == sid)
    ru = next(s for s in load('RU', 'ReliquarySet.json') if s['SetId'] == sid)
    return {
        'key': key, 'name': {'en': en['Name'], 'ru': ru['Name']}, 'rarities': [4, 5], 'setNum': en['NeedNumber'],
        'effects': {l: {str(n): clean(d) for n, d in zip(s['NeedNumber'], s['Descriptions'])} for l, s in (('en', en), ('ru', ru))},
    }


def main():
    rj = lambda n: json.load(open(os.path.join(DATA, n), encoding='utf-8'))
    wj = lambda n, o: open(os.path.join(DATA, n), 'w', encoding='utf-8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':')) + '\n')
    index, meta, weapons, sets = rj('characterIndex.json'), rj('charMeta.json'), rj('weapons.json'), rj('artifactSets.json')
    added = []
    for key, cid in ITEMS['chars'].items():
        c = character(key, cid)
        open(os.path.join(DATA, 'characters', f'{key}.json'), 'w', encoding='utf-8').write(json.dumps(c, ensure_ascii=False, separators=(',', ':')) + '\n')
        index = [x for x in index if x['key'] != key] + [{k: c[k] for k in ('key', 'name', 'element', 'region', 'weaponType', 'rarity')}]
        meta[key] = {'moonsign': False, **BOOSTS[key]}
        added.append(key)
    for key, wid in ITEMS['weapons'].items():
        weapons[key] = weapon(key, wid)
        added.append(key)
    for key, sid in ITEMS['sets'].items():
        sets[key] = artifact_set(key, sid)
        added.append(key)
    wj('characterIndex.json', index)
    wj('charMeta.json', meta)
    wj('weapons.json', weapons)
    wj('artifactSets.json', sets)
    try:
        commit = subprocess.check_output(['git', '-C', SNAP, 'rev-parse', 'HEAD']).decode().strip()
    except Exception:
        commit = 'unknown'
    m = rj('meta.json')
    m['snap'] = {'source': 'https://github.com/DGP-Studio/Snap.Metadata', 'commit': commit, 'items': added}
    wj('meta.json', m)
    print('added', ', '.join(added), 'from Snap.Metadata', commit[:10])


if __name__ == '__main__':
    main()
