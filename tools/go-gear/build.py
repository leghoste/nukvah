"""go-gear.json (GO weapon/set sheets, dumped by extract.test.ts) -> web/src/data/gear.json.

Per weapon / set: the formula trees our engine evaluates (core/gear/goGear.ts):
  self  - stats the holder gets (GO premod + total; total-stage ATK/EM go to atk_total / eleMas_total)
  team  - GO teamBuff (every party member, the holder included; `target.*` reads the receiver)
  ns    - GO nonStacking entries (which holder's copy of a non-stacking buff counts)
  conds - the sheet's conditionals: path name, states, label (GO translations, en / ru where GO has it)
Weapon base stats and substats stay with our engine (GO's `weapon.sub` reads evaluate to 0 there)."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
LOC = os.path.join(HERE, '..', '..', '.cache', 'go', 'libs', 'gi', 'localization', 'assets', 'locales')
GEN = os.path.join(HERE, '..', '..', '.cache', 'go', 'libs', 'gi', 'dm-localization', 'assets', 'locales')
src = json.load(open(os.path.join(HERE, 'go-gear.json'), encoding='utf-8'))
RU = json.load(open(os.path.join(HERE, 'ru.json'), encoding='utf-8'))   # Russian GO lacks, and names for unnamed conditions

_ns = {}
def ns(lang, name):
    k = (lang, name)
    if k not in _ns:
        p = os.path.join(GEN if name.endswith('_gen') else LOC, lang, name + '.json')
        _ns[k] = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    return _ns[k]

def tr(t, lang):
    """GO <Translate ns key18 values> -> text (None if missing)"""
    if not isinstance(t, dict) or 'tr' not in t:
        return None
    t = t['tr']
    cur = ns(lang, t['ns'])
    for part in (t.get('key') or '').split('.'):
        cur = cur.get(part) if isinstance(cur, dict) else None
    if isinstance(cur, dict):   # i18next plural forms
        cur = cur.get('other') or next(iter(cur.values()), None)
    if not isinstance(cur, str):
        return None
    for k, v in (t.get('values') or {}).items():
        cur = cur.replace('{{%s}}' % k, str(v))
    cur = re.sub(r'<[^>]+>', '', cur)
    return re.sub(r'\{\{[^}]*\}\}', '', cur).strip()

def text(t):
    en = tr(t, 'en')
    if en is None:
        return None
    ru = tr(t, 'ru')
    return {'en': tidy(en), 'ru': tidy(RU_FIX.get(en) or (ru if ru and ru != en else RU.get(en, en)))}

def tidy(s):
    """GO's texts with doubled spaces, a trailing comma (\"…с Гидро реакцией,\") or a small first letter"""
    s = re.sub(r'\s+', ' ', s).strip().rstrip(',;').strip()
    return s[:1].upper() + s[1:]

# GO's Russian that says something else than the English ("После воздействия с Гидро реакцией" for a Hydro Swirl)
RU_FIX = {'After triggering an Elemental Reaction': 'После элементальной реакции',
          **{f'After triggering {a} {e} Swirl reaction': f'После Рассеивания {r}'
             for a, e, r in (('a', 'Hydro', 'Гидро'), ('a', 'Pyro', 'Пиро'), ('a', 'Cryo', 'Крио'), ('an', 'Electro', 'Электро'))}}

def strip(n):
    """keep what evaluation needs: operation, operands, path, value, list, table, accu"""
    if isinstance(n, list):
        return [strip(x) for x in n]
    if not isinstance(n, dict):
        return n
    out = {'op': n['operation']}
    if n.get('operands'):
        out['o'] = [strip(x) for x in n['operands']]
    for k in ('path', 'value', 'list'):
        if k in n:
            out[k[0] if k != 'list' else 'l'] = n[k]
    if 'table' in n:
        out['t'] = {k: strip(v) for k, v in n['table'].items()}
    if n.get('accu') == 'small':
        out['small'] = 1
    return out

def is_zero(n):
    return isinstance(n, dict) and n.get('operation') == 'const' and n.get('value') == 0

def section(sec, total_stage=False):
    out = {}
    for k, v in (sec or {}).items():
        if not isinstance(v, dict) or 'operation' not in v or is_zero(v):
            continue
        if v['operation'] == 'read' and v.get('path') == ['weapon', 'sub']:
            continue   # the weapon substat: our engine has it
        key = 'dmg_' if k == 'all_dmg_' else k
        if total_stage and key in ('atk', 'eleMas'):
            key += '_total'
        out[key] = strip(v)
    return out

def merge(a, b):
    for k, v in b.items():
        a[k] = {'op': 'add', 'o': [a[k], v]} if k in a else v
    return a

def docs(kind, sheet):
    if kind == 'weapons':
        return sheet.get('document', [])
    return [x for n in ('1', '2', '4') for x in ((sheet.get(n) or {}).get('document') or [])]

def find_docs(o, path, out):
    """every sheet object describing conditional `path` (top-level entries, or per-state entries like VV's swirls)"""
    if isinstance(o, dict):
        if o.get('path') == path:
            out.append(o)
        for v in o.values():
            find_docs(v, path, out)
    elif isinstance(o, list):
        for v in o:
            find_docs(v, path, out)
    return out

def timing(docs_):
    """duration / cooldown seconds GO's sheet shows for a conditional"""
    out = {}
    def walk(o):
        if isinstance(o, dict):
            t = o.get('text')
            if isinstance(t, dict) and 'tr' in t and isinstance(o.get('value'), (int, float)):
                k = t['tr'].get('key', '')
                if (k == 'duration' or k.startswith('effectDuration')) and 'dur' not in out:
                    out['dur'] = o['value']
                if k == 'cd' and 'cd' not in out:
                    out['cd'] = o['value']
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(docs_)
    return out

TRIGGERS = [
    ('swapOut', r'switching from this character'),
    ('teamHit', r'party member|nearby party|teammate|\(4pc, \d+s\)|nightsoul.s blessing: '),
    ('skillOrBurst', r'skill or (an )?ele(mental)?\.? burst|skill/burst'),
    ('burst', r'after using (an )?ele(mental)?\.? burst|after (casting|unleashing) (an )?elemental burst'),
    ('skill', r'after using (an )?ele(mental)?\.? skill'),
    ('offField', r'off-field|not on the field'),
    ('enemy', r'enemy|opponent'),
    ('hit', r'after (hitting|dealing|an? .*hits?|.*attacks? hit)|hit an opponent|triggering|triggers'),
]

# names GO gives badly: a picker label that reads as nothing on its own, a broken Russian translation
NAMES = {'BlizzardStrayer.state': {'en': 'Enemy affected by Cryo or Frozen', 'ru': 'Враг под Крио или заморожен'},
         'ThunderingPulse.RuleByThunder': {'en': 'Thunder Emblem stacks', 'ru': 'Стаки Громовой эмблемы'}}

# timings GO's sheet does not show (game text)
FIXED = {'AThousandBlazingSuns.passive': {'extend': 2, 'extendMax': 6},   # Flamestrider hits extend it by 2s, 6s at most
         **{f'ScrollOfTheHeroOfCinderCity.react_{e}': {'dur': 15} for e in ('anemo', 'geo', 'electro', 'hydro', 'pyro', 'cryo', 'dendro')},
         **{f'ScrollOfTheHeroOfCinderCity.nightsoul_{e}': {'dur': 20} for e in ('anemo', 'geo', 'electro', 'hydro', 'pyro', 'cryo', 'dendro')}}

def trigger(name, states):
    if not (len(states) == 1):
        return 'stacks'
    low = (name or {}).get('en', '').lower()
    for k, rx in TRIGGERS:
        if re.search(rx, low):
            return k
    return 'state'

def cond_reads(n, found):
    """conditionals the formulas read, with the state strings they compare against"""
    if isinstance(n, dict):
        o = n.get('operands') or []
        if n.get('operation') in ('match',) and len(o) >= 2:
            for a, b in ((o[0], o[1]), (o[1], o[0])):
                if a.get('operation') == 'read' and a.get('path', [''])[0] == 'conditional' and b.get('operation') == 'const' and isinstance(b.get('value'), str):
                    found.setdefault(tuple(a['path'][1:]), []).append(b['value'])
        if n.get('operation') == 'lookup' and o and o[0].get('operation') == 'read' and o[0].get('path', [''])[0] == 'conditional':
            found.setdefault(tuple(o[0]['path'][1:]), []).extend(n.get('table', {}).keys())
        if n.get('operation') == 'read' and n.get('path', [''])[0] == 'conditional':
            found.setdefault(tuple(n['path'][1:]), [])
        for v in n.values():
            cond_reads(v, found)
    elif isinstance(n, list):
        for v in n:
            cond_reads(v, found)
    return found

def conds(kind, key, v):
    found = cond_reads({k: x for k, x in v['data'].items() if k != 'display'}, {})
    out = []
    for (owner, cid), vals in found.items():
        if owner != key:
            continue
        docs_ = find_docs(v['sheet'], [owner, cid], [])
        states = []
        for d in docs_:
            for st in (d.get('states') or {}):
                if st not in states:
                    states.append(st)
        for x in vals:
            if x not in states:
                states.append(x)
        if not states:
            continue
        name = next((text(d.get('name')) for d in docs_ if text(d.get('name'))), None)
        labels = [next((text((d.get('states') or {}).get(st, {}).get('name')) for d in docs_ if text((d.get('states') or {}).get(st, {}).get('name'))), None) for st in states]
        if name is None and len(states) == 1 and labels[0]:
            name = labels[0]
        if name is None and 'id:' + cid in RU:
            name = {'en': RU['id:' + cid][0], 'ru': RU['id:' + cid][1]}
        out.append({'id': cid, 'states': states, 'labels': labels if any(labels) else None,
                    'name': NAMES.get(f'{key}.{cid}') or name or {'en': cid, 'ru': cid}, 'team': any(d.get('teamBuff') for d in docs_),
                    'trigger': trigger(name, states), **timing(docs_), **FIXED.get(f'{key}.{cid}', {})})
    return out

def procs(display):
    """damage procs (GO customDmgNode): base formula, move, element (None = the holder's)"""
    out = []
    def walk(o, name):
        if isinstance(o, dict):
            if o.get('operation') == 'data' and isinstance(o.get('data'), dict) and 'hit' in o['data'] and 'base' in o['data']['hit']:
                h = o['data']['hit']
                const = lambda n: n.get('value') if isinstance(n, dict) and n.get('operation') == 'const' else None
                out.append({'name': name, 'base': strip(h['base']), 'move': const(h.get('move')) or 'elemental', 'ele': const(h.get('ele'))})
                return
            for k, v in o.items():
                walk(v, k if isinstance(v, dict) and 'operation' in v else name)
        elif isinstance(o, list):
            for v in o:
                walk(v, name)
    walk(display, '')
    return out

def item(kind, key, v):
    d = v['data']
    selfs = merge(section(d.get('premod')), section(d.get('total'), True))
    tb = d.get('teamBuff') or {}
    team = merge(section(tb.get('premod')), section(tb.get('total'), True))
    nsn = {k: strip(n) for k, n in (tb.get('nonStacking') or d.get('nonStacking') or {}).items()}
    out = {}
    if selfs: out['self'] = selfs
    if team: out['team'] = team
    if nsn: out['ns'] = nsn
    cs = conds(kind, key, v)
    if cs: out['conds'] = cs
    pr = procs(d.get('display') or {})
    if pr: out['procs'] = pr
    return out

# Data errors in GO's sheets, each confirmed against two other sources (gcsim's weapon code and genshin.aspirine.su's
# data), checked 2026-11-30: a refinement table to replace, by weapon and the wrong table
VALUE_FIX = {
    'DarkIronSword': ([-1, 0.2, 0.25, 0.3, 0.35, 0.5], [-1, 0.2, 0.25, 0.3, 0.35, 0.4]),   # ATK +20–40%
    'PolarStar': ([-1, 0.3, 0.375, 0.45, 0.528, 0.6], [-1, 0.3, 0.375, 0.45, 0.525, 0.6]),   # 3 stacks: 52.5% at R4
}
# damage procs GO's sheets leave out (same two sources): Scion's Sunfire Arrow, Physical, 60–120% ATK, once every 10s
PROC_ADD = {
    'ScionOfTheBlazingSun': [{'name': 'sunfire', 'base': {'op': 'mul', 'o': [
        {'op': 'subscript', 'o': [{'op': 'read', 'p': ['weapon', 'refinement']}], 'l': [-1, 0.6, 0.75, 0.9, 1.05, 1.2]},
        {'op': 'read', 'p': ['total', 'atk']}]}, 'move': 'elemental', 'ele': 'physical'}],
}

def fix_values(o, bad, good):
    if isinstance(o, dict):
        if o.get('op') == 'subscript' and o.get('l') == bad: o['l'] = good
        for v in o.values(): fix_values(v, bad, good)
    elif isinstance(o, list):
        for v in o: fix_values(v, bad, good)

# GO's sheet key for Starsealed Edict is misspelt (its formulas read the right one), which also hid its conditions
KEY_FIX = {'StaresealedEdict': 'StarsealedEdict'}
for bad, good in KEY_FIX.items():
    if bad in src['weapons']: src['weapons'][good] = src['weapons'].pop(bad)

def starsealed(it):
    """GO adds the Radiance part to plain CRIT DMG; the game text (and gcsim) give it to Stellar-Conduct hits only"""
    cd = it['self']['critDMG_']
    parts = cd['o'] if cd.get('op') == 'add' else [cd]
    flat = [x for p in parts for x in (p['o'] if p.get('op') == 'add' else [p])]
    static = next(x['o'][2] if x.get('op') == 'match' and x['o'][0].get('p') == ['weapon', 'key'] else x for x in flat if 'radiance' not in json.dumps(x))
    it['self'] = {**it['self'], 'critDMG_': static, 'stellarconduct_critDMG_': next(x for x in flat if 'radiance' in json.dumps(x))}
    for c in it.get('conds', []):
        if c['id'] == 'skill': c.update(trigger='skill', dur=20)

res = {'note':'Weapon passives and artifact set effects from Genshin Optimizer sheets (MIT), as formula trees; built by tools/go-gear.',
       'weapons': {}, 'sets': {}}
for kind in ('weapons', 'sets'):
    for key, v in sorted(src[kind].items()):
        it = item(kind, key, v)
        if kind == 'weapons' and key in VALUE_FIX: fix_values(it, *VALUE_FIX[key])
        if kind == 'weapons' and key == 'StarsealedEdict': starsealed(it)
        if kind == 'weapons' and key in PROC_ADD: it['procs'] = it.get('procs', []) + PROC_ADD[key]
        if it:
            res[kind][key] = it
# items GO has no sheet for yet, written by hand (manual.py -> manual.json); GO's own sheet wins once it has one
manual = json.load(open(os.path.join(HERE, 'manual.json'), encoding='utf-8'))
for kind in ('weapons', 'sets'):
    for key, it in manual[kind].items():
        res[kind].setdefault(key, it)
json.dump(res, open(os.path.join(HERE, '..', '..', 'web', 'src', 'data', 'gear.json'), 'w', encoding='utf-8', newline='\n'), separators=(',', ':'), ensure_ascii=False)
print('weapons', len(res['weapons']), 'sets', len(res['sets']), 'conds', sum(len(x.get('conds', [])) for k in ('weapons', 'sets') for x in res[k].values()),
      'unlabelled', sum(1 for k in ('weapons', 'sets') for x in res[k].values() for c in x.get('conds', []) if not c['name']))
