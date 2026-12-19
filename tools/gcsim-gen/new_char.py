"""Scaffold a character gcsim lacks into a gcsim checkout (.cache/gcsim): keys, shortcut, import, icon, catalog entry
and data.go (talent tables) from Snap.Metadata (.cache/snap). The kit itself (<name>.go) is written by hand.
usage: python tools/gcsim-gen/new_char.py <SnapId> <gcsimKey> <GoConst> <Element> <WeaponClass>
e.g.   python tools/gcsim-gen/new_char.py 10000149 anastasya Anastasya Ice WEAPON_BOW"""
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SNAP = os.path.join(ROOT, '.cache', 'snap', 'Genshin', 'EN')
G = os.path.join(ROOT, '.cache', 'gcsim')
sid, key, const, ele, wclass = sys.argv[1:6]
A = json.load(open(os.path.join(SNAP, 'Avatar', f'{sid}.json')))
S = A['SkillDepot']
BODY = {1: 'BOY', 2: 'GIRL', 3: 'LADY', 4: 'MALE', 5: 'LOLI'}[A['Body']]
CURVE = {11: 'GROW_CURVE_HP_S4', 12: 'GROW_CURVE_ATTACK_S4', 21: 'GROW_CURVE_HP_S5', 22: 'GROW_CURVE_ATTACK_S5', 31: 'GROW_CURVE_ATTACK_S5'}

def edit(path, anchor, add, before=True):
    p = os.path.join(G, path); s = open(p).read()
    if add.strip() in s: return
    assert anchor in s, (path, anchor)
    s = s.replace(anchor, add + anchor if before else anchor + add, 1)
    open(p, 'w').write(s)

edit('pkg/core/keys/character.dm.go', '\tInvalidChar                   // invalidchar', f'\t{const:<29} // {key} (nukvah patch: not in upstream gcsim)\n')
edit('pkg/core/keys/character.dm.go', '\t"invalidchar",\n', f'\t"{key}",\n')
edit('pkg/core/keys/character.dm.go', '\tInvalidChar,\n}', f'\t{const},\n')
edit('pkg/shortcut/character.dm.go', '\n}', f'\n\t"{key}": keys.{const},', before=False) if False else None
p = os.path.join(G, 'pkg/shortcut/character.dm.go'); s = open(p).read()
if f'keys.{const},' not in s:
    s = s.rstrip()[:-1] + f'\t"{key}": keys.{const},\n}}\n'; open(p, 'w').write(s)
p = os.path.join(G, 'internal/services/assets/character.dm.go'); s = open(p).read()
if A['Icon'] not in s:
    s = s.replace('"lohen":             "UI_AvatarIcon_Lohen",\n', f'"lohen":             "UI_AvatarIcon_Lohen",\n\t"{key}": "{A["Icon"]}",\n', 1); open(p, 'w').write(s)
p = os.path.join(G, 'pkg/simulation/imports.character.dm.go'); s = open(p).read()
imp = f'\t_ "github.com/genshinsim/gcsim/internal/characters/{key}"\n'
if imp not in s:
    lines = s.split('\n'); i = max(j for j, l in enumerate(lines) if l.startswith('\t_ "github.com/genshinsim/gcsim/internal/characters/'))
    lines.insert(i + 1, imp.rstrip('\n')); open(p, 'w').write('\n'.join(lines))

# catalog entry: base stats, curves, ascension
PROMO = [x for x in json.load(open(os.path.join(SNAP, 'AvatarPromote.json'))) if x['Id'] == A['PromoteId']]
PROP = {'FIGHT_PROP_BASE_HP': 'FIGHT_PROP_BASE_HP', 'FIGHT_PROP_BASE_DEFENSE': 'FIGHT_PROP_BASE_DEFENSE', 'FIGHT_PROP_BASE_ATTACK': 'FIGHT_PROP_BASE_ATTACK'}
SNAPPROP = {1: 'FIGHT_PROP_BASE_HP', 4: 'FIGHT_PROP_BASE_ATTACK', 7: 'FIGHT_PROP_BASE_DEFENSE', 20: 'FIGHT_PROP_CRITICAL', 22: 'FIGHT_PROP_CRITICAL_HURT',
            23: 'FIGHT_PROP_CHARGE_EFFICIENCY', 28: 'FIGHT_PROP_ELEMENT_MASTERY', 6: 'FIGHT_PROP_ATTACK_PERCENT', 3: 'FIGHT_PROP_HP_PERCENT', 9: 'FIGHT_PROP_DEFENSE_PERCENT', 26: 'FIGHT_PROP_HEAL_ADD'}
curves = {c['Type']: c['Value'] for c in A['GrowCurves']}
def cv(t):
    v = curves[t]; return {21: 'GROW_CURVE_HP_S5', 31: 'GROW_CURVE_ATTACK_S5', 11: 'GROW_CURVE_HP_S4', 12: 'GROW_CURVE_ATTACK_S4'}[v]
promo = ''
for i, pr in enumerate(sorted(PROMO, key=lambda x: x['Level'])):
    mx = [20, 40, 50, 60, 70, 80, 90][i]
    props = ''.join(f'\t\t\t\t\t\t{{\n\t\t\t\t\t\t\tPropType: model.FightPropType_{SNAPPROP[a["Type"]]},\n\t\t\t\t\t\t\tValue:    {a["Value"]},\n\t\t\t\t\t\t}},\n' for a in pr['AddProperties'] if i > 0)
    promo += f'\t\t\t\t{{\n\t\t\t\t\tMaxLevel: {mx},\n' + (f'\t\t\t\t\tAddProps: []*model.PromotionAddProp{{\n{props}\t\t\t\t\t}},\n' if i > 0 else '') + '\t\t\t\t},\n'
bv = A['BaseValue']
ent = f'''\tkeys.{const}: {{
\t\tId:          {sid},
\t\tSubId:       {S['Id'] if 'Id' in S else int(sid) % 1000 * 100 + 1},
\t\tKey:         "{key}",
\t\tRarity:      model.QualityType_QUALITY_ORANGE,
\t\tBody:        model.BodyType_BODY_{BODY},
\t\tRegion:      model.AssocType_ASSOC_TYPE_SNEZHNAYA_STAR,
\t\tElement:     model.ElementType_{ele},
\t\tWeaponClass: model.WeaponType_{wclass},
\t\tIconName:    "{A['Icon']}",
\t\tStats: &model.AvatarStatsData{{
\t\t\tBaseHp:   {bv['HpBase']},
\t\t\tBaseAtk:  {bv['AttackBase']},
\t\t\tBaseDef:  {bv['DefenseBase']},
\t\t\tHpCurve:  model.GrowCurveType_{cv(1)},
\t\t\tAtkCurve: model.GrowCurveType_{cv(4)},
\t\t\tDefCruve: model.GrowCurveType_{cv(7)},
\t\t\tPromoData: []*model.PromotionData{{
{promo}\t\t\t}},
\t\t}},
\t\tSkillDetails: &model.AvatarSkillsData{{
\t\t\tSkill:           {S['Skills'][1]['Id']},
\t\t\tBurst:           {S['EnergySkill']['Id']},
\t\t\tAttack:          {S['Skills'][0]['Id']},
\t\t\tBurstEnergyCost: {float(S['EnergySkill']['Proud']['Parameters'][0]['Parameters'][-1])},
\t\t}},
\t}},
'''
p = os.path.join(G, 'pkg/catalog/character.dm.go'); s = open(p).read()
if f'keys.{const}: {{' not in s:
    i = s.index('var CharacterMap = map[keys.Char]*model.AvatarData{'); j = s.index('\n}\n', i)
    s = s[:j + 1] + ent + s[j + 1:]; open(p, 'w').write(s)

# data.go: every talent parameter row by level
def rows(sk):
    P = sk['Proud']['Parameters']; n = len(P[0]['Parameters'])
    return [[round(P[l]['Parameters'][k], 6) for l in range(len(P))] for k in range(n)]
out = [f'// {A["Name"]}\'s talent tables from the game (Snap.Metadata, MIT), written by tools/gcsim-gen/new_char.py: gcsim has no\n// datamine for {A["Name"]}. Index = talent level - 1; autoN, skillN and burstN are the game\'s parameter rows in order.\n\npackage {key}\n\nvar (']
for name, sk in (('auto', S['Skills'][0]), ('skill', S['Skills'][1]), ('burst', S['EnergySkill'])):
    for k, r in enumerate(rows(sk)):
        r = (r + [r[-1]] * 15)[:15]
        out.append(f'\t{name}{k} = []float64{{{", ".join(repr(float(x)) for x in r)}}}')
out.append(')\n')
os.makedirs(os.path.join(G, 'internal/characters', key), exist_ok=True)
open(os.path.join(G, 'internal/characters', key, 'data.go'), 'w').write('\n'.join(out))
print('ok', key)
