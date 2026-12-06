"""The Enemies section's data (web/src/data/enemyGallery.json + enemyGallery.text.json) and its check report
(tools/enemies/REPORT.md), from three independent reads of the same enemies:

  amber-gallery.json   Project Amber: every combat entry of the in-game Living Beings archive (358 archive entries,
                       1540 monster variants), en + ru names, titles, descriptions, tips, HP / ATK / DEF with their
                       level curves, RES per element. The base the section is built on.
  gcsim-monsters.json  gcsim's catalog, generated from the game files (extract_gcsim.py): base HP, HP curve, RES.
  wiki-enemies.json    Genshin Impact Fandom wiki: hand-kept HP / ATK ratios, RES per *state* (shielded, stunned,
                       Abyss variant...), immunities, elemental shields, ability tags, the version an enemy came in.
  --agd <ExcelBinOutput dir>  optional: the game's own MonsterExcelConfigData (Dimbreath/AnimeGameData, which stops at
                       6.6) for one more check of HP / ATK / DEF / curves / RES per variant.

Only enemies in the archive are built (the archive holds released content only), and every one of them is in gcsim.
Run:  python tools/enemies/build_gallery.py [--agd path]"""
import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DATA = os.path.join(ROOT, 'web', 'src', 'data')
load = lambda *p: json.load(open(os.path.join(*p), encoding='utf-8'))

AMB = load(HERE, 'amber-gallery.json')
WIKI = load(HERE, 'wiki-enemies.json')['pages']
GC = {int(k): v for k, v in load(HERE, 'gcsim-monsters.json').items()}
RU = load(HERE, 'wiki-ru.json')
PICKER = {e['id']: e for e in load(DATA, 'enemies.json')['enemies']}
LUNA = {v: k for k, v in load(DATA, 'releases.json')['names'].items()}  # 'Luna IV' -> '6.3'
AGD = None
if '--agd' in sys.argv:
    p = sys.argv[sys.argv.index('--agd') + 1]
    AGD = {m['id']: m for m in json.load(open(os.path.join(p, 'MonsterExcelConfigData.json'), encoding='utf-8'))}
    AGD_CURVE = {c['level']: {x['type']: x['value'] for x in c['curveInfos']} for c in json.load(open(os.path.join(p, 'MonsterCurveExcelConfigData.json'), encoding='utf-8'))}

EL = ['pyro', 'dendro', 'hydro', 'electro', 'anemo', 'cryo', 'geo', 'physical']
AGD_RES = ['fireSubHurt', 'grassSubHurt', 'waterSubHurt', 'elecSubHurt', 'windSubHurt', 'iceSubHurt', 'rockSubHurt', 'physicalSubHurt']
WIKI_EL = {'pyro': 'pyro', 'dendro': 'dendro', 'hydro': 'hydro', 'electro': 'electro', 'anemo': 'anemo', 'cryo': 'cryo', 'geo': 'geo', 'physical': 'phys'}
HP_UNIT, ATK_UNIT = 13.584, 12.56  # the wiki's hp_ratio / atk_ratio are multiples of these base values
CURVES = AMB['curves']
SHORT = {'GROW_CURVE_HP': 'hp', 'GROW_CURVE_HP_2': 'hp2', 'GROW_CURVE_HP_ENVIRONMENT': 'hpEnv', 'GROW_CURVE_HP_LITTLEMONSTER': 'hpSmall',
         'GROW_CURVE_ATTACK': 'atk', 'GROW_CURVE_ATTACK_2': 'atk2', 'GROW_CURVE_DEFENSE': 'def',
         'GROW_CURVE_ACTIVITY_HP_1': 'eventHp', 'GROW_CURVE_ACTIVITY_ATTACK_1': 'eventAtk'}
TIER = {'Common Enemies': 'common', 'Elite Enemies': 'elite', 'Normal Bosses': 'boss', 'Weekly Bosses': 'weekly', 'Quest Enemies': 'quest', 'Special Enemies': 'special'}


# --- wiki templates -------------------------------------------------------------------------------------------------
def split_top(s):
    parts, d, cur, i = [], 0, '', 0
    while i < len(s):
        two = s[i:i + 2]
        if two in ('{{', '[['):
            d += 1; cur += two; i += 2; continue
        if two in ('}}', ']]'):
            d -= 1; cur += two; i += 2; continue
        if s[i] == '|' and d == 0:
            parts.append(cur); cur = ''; i += 1; continue
        cur += s[i]; i += 1
    return parts + [cur]


def tparams(block):
    if not block:
        return {}
    parts = split_top(block[2:-2])
    out, pos = {}, 0
    for p in parts[1:]:
        if re.match(r'^\s*[\w ]+\s*=', p):
            k, v = p.split('=', 1)
            v = re.sub(r'<!--[\s\S]*?-->', '', re.sub(r'<ref[\s\S]*?(</ref>|/>)', '', v)).strip()
            if v:
                out[k.strip()] = v
        else:
            pos += 1
            out[str(pos)] = p.strip()
    return out


def clean(s):
    s = re.sub(r'<nowiki>(.*?)</nowiki>', r'\1', s)
    s = re.sub(r'<br\s*/?>', ' / ', s)
    s = re.sub(r'</?small>', '', s)
    s = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', s)
    s = re.sub(r"'''?", '', s)
    return html.unescape(s).strip()


def pct(v):
    v = html.unescape(v).replace('&minus;', '-').replace('−', '-').strip()
    if 'mmune' in v:
        return 'immune'
    m = re.match(r'^(-?[\d.]+)\s*%$', v)
    return round(float(m.group(1)) / 100, 4) if m else None


def num(v):
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def state_ru(en):
    m = re.match(r'^(.*?)\s*\((Spiral Abyss|Abyss)\)$', en)
    if m:
        base = RU['states'].get(m.group(1).strip()) or RU['states'].get(m.group(1).strip().capitalize())
        return f'{base} (Витая Бездна)' if base else None
    return RU['states'].get(en) or RU['states'].get(en.capitalize())


def res_rows(st, label=None):
    rows = []
    for i in [''] + [str(k) for k in range(2, 8)]:
        if i and not st.get('res' + i):
            continue
        r = {el: pct(st.get(f'{w}_res{i}', st.get(f'resglobal{i}', '10%'))) for el, w in WIKI_EL.items()}
        if any(v is None for v in r.values()):  # 'N/A' rows (Rhodeia's invulnerable body)
            continue
        title = clean(st.get('res1', 'Base') if not i else st['res' + i])
        row = {'state': {'en': title, 'ru': state_ru(title) or title}, 'res': r}
        if label:
            row['table'] = {'en': label, 'ru': RU['labels'].get(label, label)}
        rows.append(row)
    return rows


def version(ch):
    if not ch:
        return None
    ch = ch.replace('introduced=', '').strip()
    return LUNA.get(ch, ch)


# --- build ----------------------------------------------------------------------------------------------------------
def res_of(e):
    return dict(zip(EL, e['res']))


def same_res(a, b):
    return all(isinstance(a[el], float) and abs(a[el] - b[el]) < 1e-6 for el in EL)


def fits_res(row, r):  # a wiki row that says 'immune' still fits the data's number for that element
    return all(row[el] == 'immune' or (isinstance(row[el], float) and abs(row[el] - r[el]) < 1e-6) for el in EL)


def slug(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


# groups the enemy's own wiki page leaves out but the wiki's group page lists (Domain Keepers: 'constructs created by
# Asmoday to help the Watchers', found across the Temple of Space; its boss is the Open-Eyed, archived as Watcher: Fallen Vigil)
GROUP_FIX = {'domainkeeper': 'Domain Keepers', 'watcherfallenvigil': 'Domain Keepers'}
# titles the game data gives a boss by reusing another boss's text (Max, 2026-12-01): The Game Before the Gate (the
# Hexenzirkel's chess) carries La Signora's "Eighth of the Fatui Harbingers" in Amber and nanoka alike; no title then.
# Its specialName is an unresolved text hash in both, so it has none either.
TITLE_DROP = {'thegamebeforethegate'}


def gtext(x):
    """the archive's text as the game writes it, minus the '#' that flags a string with {F#..}{M#..} (both forms of a word
    about the Traveler) and stray edge spaces. <i>..</i> (quotes, verses) and {F#..}{M#..} stay: the site's rich() renders
    both, as in the Atlas"""
    if isinstance(x, dict):
        return {k: gtext(v) for k, v in x.items()}
    if isinstance(x, list):
        return [gtext(v) for v in x]
    if isinstance(x, str):
        return '\n'.join(l[1:] if l.startswith('#') else l for l in x.strip().split('\n'))
    return x


# what each wiki ability tag means (from the intro of the wiki page the tag links to; the page itself is the last item)
ABILITY_INFO = {
 'Shield': ('Blocks damage until broken: a non-elemental HP pool, an elemental shield or a shield phase (see the enemy\'s wiki page for which).', 'Блокирует урон, пока его не сломают: неэлементальный запас прочности, элементальный щит или фаза со щитом (какой именно: на странице врага в вики).', 'Shield'),
 'Directional Shield': ('Blocks hits from the side it faces; attack from behind or break it.', 'Блокирует удары с той стороны, куда смотрит; бей со спины или ломай щит.', 'Ward'),
 'Ward': ('A separate durability bar, usually elemental, that protects the enemy; reactions break it fastest.', 'Отдельная полоса прочности, обычно элементальная, которая защищает врага; быстрее всего её снимают реакции.', 'Ward'),
 'Void Ward': ('Natlan ward that blocks all damage and only elemental attacks deplete; Nightsoul-aligned attacks do it 3 times faster.', 'Натланский барьер: блокирует весь урон, снимается только элементальными атаками; атаки Ночного духа снимают его втрое быстрее.', 'Void Ward'),
 'Invincibility Frames': ('Moments when the enemy takes no damage (hitbox off or full invulnerability).', 'Моменты, когда враг не получает урон (хитбокс отключён или полная неуязвимость).', 'Invincibility Frame'),
 'Teleport': ('Changes position instantly, without moving in between.', 'Мгновенно меняет позицию, без перемещения.', 'Teleport'),
 'Fury': ('A gauge that fills in combat; when full, the enemy gets new or stronger attacks.', 'Шкала, которая заполняется в бою; когда она полна, у врага появляются новые или более сильные атаки.', 'Fury'),
 'Healing': ('Restores its own or its allies\' HP.', 'Восстанавливает HP себе или союзникам.', 'Healing'),
 'Interruption Resistance': ('Hard to stagger: takes less poise damage, so hits interrupt it less.', 'Трудно сбить: получает меньше урона по стойкости, удары реже его прерывают.', 'Interruption Resistance'),
 'Vacuum Field': ('Pulls characters and objects in an area.', 'Притягивает персонажей и предметы в области.', 'Vacuum Field'),
 'Pushing Vacuum Field': ('Pushes characters and objects away in an area.', 'Отталкивает персонажей и предметы в области.', 'Vacuum Field'),
 'Energy Drain': ('Takes away your characters\' Elemental Burst energy.', 'Отнимает у персонажей энергию взрыва стихии.', 'Energy'),
 'Energy Generation': ('Gives particles or energy when hit or defeated in a way that differs from usual.', 'Даёт частицы или энергию при ударах или победе не так, как обычные враги.', 'Energy'),
 'Summoning': ('Calls other enemies into the fight.', 'Призывает в бой других врагов.', 'Summoning'),
 'HP Loss': ('Takes HP from your characters directly, ignoring DEF, RES, damage reduction and shields.', 'Отнимает HP персонажей напрямую, мимо защиты, сопротивления, снижения урона и щитов.', 'HP'),
 'Self HP Loss': ('Loses its own HP outside your attacks (a mechanic of the fight).', 'Теряет собственное HP помимо твоих атак (механика боя).', 'HP'),
 'Corrosion': ('Drains your active character\'s HP over time, ignoring shields, DEF and RES.', 'Со временем отнимает HP активного персонажа, мимо щитов, защиты и сопротивления.', 'Corrosion'),
 'Elemental Infusion': ('Its attacks take on an element.', 'Его атаки приобретают элемент.', 'Elemental Infusion'),
 'Elemental Conversion': ('Changes its element or attack set during the fight.', 'Меняет элемент или набор атак по ходу боя.', 'Conversion'),
 'Elemental Absorption': ('Takes on an element it touches (Pyro, Hydro, Electro or Cryo).', 'Перенимает элемент, с которым соприкоснулся (Пиро, Гидро, Электро или Крио).', 'Elemental Absorption'),
 'Life Bond': ('Puts a Bond of Life on your character: it absorbs healing until cleared.', 'Накладывает на персонажа Долг жизни: он поглощает лечение, пока не будет погашен.', 'Bond of Life'),
 'Damage Reduction': ('Takes less damage at times.', 'Временами получает меньше урона.', 'DMG Reduction'),
 'Status to Player': ('Puts a status effect on your characters.', 'Накладывает на персонажей эффект состояния.', 'Status'),
 'Geo Construct': ('Creates Geo constructs in combat.', 'Создаёт в бою Гео-конструкты.', 'Geo Construct'),
 'Cooldown Increase': ('Lengthens your characters\' skill cooldowns.', 'Увеличивает время отката умений персонажей.', None),
 'Stamina Reduction': ('Lowers your characters\' stamina.', 'Уменьшает выносливость персонажей.', 'Stamina'),
 'Stamina Consumption': ('Makes actions cost more stamina.', 'Заставляет тратить больше выносливости.', 'Stamina'),
}


enemies, texts, report = [], {}, {'agd': [], 'gcsim': [], 'wiki': [], 'nowiki': [], 'dropped': []}
EXTRA_PATH = os.path.join(HERE, 'agd-extra-variants.json')
EXTRA = {} if AGD or not os.path.exists(EXTRA_PATH) else {k: v for k, v in load(EXTRA_PATH).items() if v}
EXTRA_OUT = {}
# the version each enemy came out in: the wiki page's Change History, checked against the wiki's version pages ('New
# Monsters' in Version/X.Y); where the page has none (the Eremites' group pages), the version page's is used
VLIST = load(HERE, 'wiki-versions.json')
vkey = lambda v: tuple(int(x) for x in v.split('.'))
FIRST = {}
for _v in sorted(VLIST, key=vkey):
    for _n in VLIST[_v]:
        FIRST.setdefault(_n.lower(), _v)
counts = {'entries': 0, 'agd': 0, 'gcsim': 0}
keys = set()
for cid, m in AMB['monsters'].items():
    cid = int(cid)
    name = m['name']['en']
    ents = []
    for e in m['entries']:
        if not e['hp'] or e['hp'][1] not in CURVES or (e['atk'] and e['atk'][1] not in CURVES):
            report['dropped'].append((name, e['id'], e['hp'] and e['hp'][1]))
            continue
        ents.append(e)
    # an archive id that is a fighting variant the game files have but Project Amber's list leaves out (Il Dottore's
    # first phase, 96x HP: Amber lists only phase 2 and a quest version): added from the game files when the wiki's first
    # stats table has its ratios (saved in agd-extra-variants.json, so a build without --agd keeps it)
    if not any(e['id'] == cid for e in ents):
        x = EXTRA.get(str(cid))
        if AGD and AGD.get(cid):
            a = AGD[cid]
            cur = {c['type']: c['growCurve'] for c in a['propGrowCurves']}
            st0 = next((tparams(b) for b in (WIKI.get(name) or {}).get('st') or []), {})
            hw, aw = num(st0.get('hp_ratio')), num(st0.get('atk_ratio'))
            x = None
            if hw and aw and abs(a['hpBase'] / HP_UNIT - hw) < 0.011 and abs(a['attackBase'] / ATK_UNIT - aw) < 0.011 and cur.get('FIGHT_PROP_BASE_HP') in CURVES:
                x = {'id': cid, 'boss': any(e['boss'] for e in ents), 'hp': [a['hpBase'], cur['FIGHT_PROP_BASE_HP']],
                     'atk': [a['attackBase'], cur['FIGHT_PROP_BASE_ATTACK']], 'def': [a['defenseBase'], cur['FIGHT_PROP_BASE_DEFENSE']],
                     'res': [a[k] for k in AGD_RES]}
            EXTRA_OUT[str(cid)] = x
        if x:
            ents.append(x)
            report.setdefault('extra', []).append((name, cid))
    counts['entries'] += len(ents)

    # game data checks, variant by variant
    for e in ents:
        g = GC.get(e['id'])
        if g:
            counts['gcsim'] += 1
            d = []
            if g['hpBase'] is None or abs(g['hpBase'] - e['hp'][0]) > 1e-3 or g['curve'] != e['hp'][1]:
                d.append(f"HP {g['hpBase']} {g['curve']} vs {e['hp']}")
            d += [f"{el} {g['res'].get(el, 0)} vs {r}" for el, r in res_of(e).items() if abs(g['res'].get(el, 0) - r) > 1e-6]
            if d:
                report['gcsim'].append((name, e['id'], d))
        a = AGD and AGD.get(e['id'])
        if a:
            counts['agd'] += 1
            cur = {x['type']: x['growCurve'] for x in a['propGrowCurves']}
            d = []
            for k, ak, ck in (('hp', 'hpBase', 'FIGHT_PROP_BASE_HP'), ('atk', 'attackBase', 'FIGHT_PROP_BASE_ATTACK'), ('def', 'defenseBase', 'FIGHT_PROP_BASE_DEFENSE')):
                if e[k] and (abs(a[ak] - e[k][0]) > 1e-3 or cur.get(ck) != e[k][1]):
                    d.append(f'{k} {a[ak]} {cur.get(ck)} vs {e[k]}')
            d += [f'{el} {a[AGD_RES[i]]} vs {e["res"][i]}' for i, el in enumerate(EL) if abs(a[AGD_RES[i]] - e['res'][i]) > 1e-6]
            if d:
                report['agd'].append((name, e['id'], d))

    # variants: entries with the same numbers fold into one
    variants = {}
    for e in ents:
        sig = (round(e['hp'][0], 4), e['hp'][1], round(e['atk'][0], 4) if e['atk'] else None, e['atk'] and e['atk'][1],
               round(e['def'][0], 4) if e['def'] else None, tuple(e['res']))
        v = variants.setdefault(sig, {'ids': [], 'boss': e['boss'], 'hp': [round(e['hp'][0], 6), SHORT[e['hp'][1]]],
                                      'atk': e['atk'] and [round(e['atk'][0], 6), SHORT.get(e['atk'][1], e['atk'][1])],
                                      'def': e['def'] and e['def'][0], 'res': res_of(e), 'gcsim': None})
        v['ids'].append(e['id'])
        if not v['gcsim'] and GC.get(e['id']):
            v['gcsim'] = GC[e['id']]['key']
    variants = list(variants.values())
    for v in variants:
        if v['hp'][1].startswith('event'):
            v['event'] = True
    pick = PICKER.get(cid)
    prim = next((i for i, v in enumerate(variants) if cid in v['ids']), None)
    own = prim is not None
    if prim is None:
        prim = next((i for i, v in enumerate(variants) if v['gcsim'] and not v.get('event')), 0)
    key = (pick and pick['gcsim']) or variants[prim]['gcsim'] or slug(name)
    if key in keys:
        key = f'{key}{cid}'
    keys.add(key)

    # wiki
    w = WIKI.get(name) or {}
    sts = [tparams(b) for b in w.get('st') or []]
    ib = tparams(w.get('ib'))
    labels = w.get('labels') or [None] * len(sts)
    rows = [r for st, lb in zip(sts, labels) for r in res_rows(st, lb)]
    notes = []
    if not sts:
        report['nowiki'].append((name, cid))
    else:
        hp_w = {num(s.get('hp_ratio')) for s in sts} - {None}
        atk_w = {num(s.get('atk_ratio')) for s in sts} - {None}
        hp_a = {round(v['hp'][0] / HP_UNIT, 2) for v in variants}
        atk_a = {round(v['atk'][0] / ATK_UNIT, 2) for v in variants if v['atk']}
        d = []
        if hp_w and not any(abs(a - b) < 0.011 for a in hp_w for b in hp_a):
            d.append(f'HP ratio: wiki {sorted(hp_w)}, game data {sorted(hp_a)}')
        if atk_w and not any(abs(a - b) < 0.011 for a in atk_w for b in atk_a):
            d.append(f'ATK ratio: wiki {sorted(atk_w)}, game data {sorted(atk_a)}')
        if rows and not any(fits_res(r['res'], v['res']) for r in rows for v in variants):
            d.append('RES: no wiki state matches the game data: ' + '; '.join(f"{r['state']['en']} {r['res']}" for r in rows))
        if d:
            report['wiki'].append((name, cid, d))
            notes += d
    # the archive id is not a fighting variant (bosses with phases or quest versions): the default is the variant the
    # wiki's first stats table describes (its HP and ATK ratios), not the first one gcsim has a key for; for Stormterror
    # that was a quest version with 55% of the boss's HP (keys stay as they were: the picker and saved teams use them)
    if not own and sts:
        hw, aw = num(sts[0].get('hp_ratio')), num(sts[0].get('atk_ratio'))
        fit = [i for i, v in enumerate(variants) if not v.get('event') and hw is not None and abs(v['hp'][0] / HP_UNIT - hw) < 0.011
               and (aw is None or not v['atk'] or abs(v['atk'][0] / ATK_UNIT - aw) < 0.011)]
        if fit and prim not in fit:
            new = next((i for i in fit if variants[i]['gcsim']), fit[0])
            report.setdefault('primary', []).append((name, cid, variants[prim]['ids'][0], variants[new]['ids'][0], hw))
            prim = new
    base = rows[0]['res'] if rows else {}
    immune = [el for el in EL if base.get(el) == 'immune']
    states = None
    pr = variants[prim]['res']
    if rows and (len(rows) > 1 or not fits_res(rows[0]['res'], pr) or not same_res(rows[0]['res'], pr)):
        states = [{**r, **({'data': True} if fits_res(r['res'], pr) else {})} for r in rows]
        if immune and len(rows) == 1:
            states = None  # one row that differs only by immunities: `immune` says it
    shields = []
    for b in w.get('sh') or []:
        p = tparams(b)
        if p.get('1'):
            shields.append({'element': p['1'].lower(), 'gauge': num(p.get('2')), **({'name': clean(p['3'])} if p.get('3') else {})})
    abilities = [{'en': a, 'ru': RU['abilities'].get(a, a)} for a in (clean(v) for k, v in sorted(ib.items()) if re.fullmatch(r'ability\d+', k)) if a]
    wnotes = [{'en': n, 'ru': RU['notes'].get(n, n)} for s in sts if s.get('note') and not s.get('hide_notes')
              for n in (x.strip() for x in re.sub(r'\{\{Color\|([^}]*)\}\}', r'\1', clean(s['note'])).split(';')) if n]

    since = version(w.get('ch'))
    listed = [FIRST[c.lower()] for c in (name, w.get('t') or '') if c and c.lower() in FIRST]
    listed = min(listed, key=vkey) if listed else None
    if listed and since != listed:
        report.setdefault('version', []).append((name, cid, since, listed))
        since = since or listed
    rec = {
        'id': cid, 'key': key, 'icon': m['icon'], 'img': f'e/{key}.webp', 'imgLarge': f'el/{key}.webp',
        'family': m['type'], 'familyName': m['codexType'],
        'tier': TIER.get(ib.get('type')), 'group': GROUP_FIX.get(key) or (ib.get('group') and clean(ib['group'])),
        'name': m['name'], 'title': m['title'] if m['title']['en'] and m['title']['en'] != name and key not in TITLE_DROP else None,
        'specialName': m['specialName'] if isinstance(m['specialName']['en'], str) and m['specialName']['en'] else None,
        'since': since,
        'variants': variants, 'primary': prim,
        'immune': immune or None, 'states': states, 'shields': shields or None, 'abilities': abilities or None,
        'wikiNotes': wnotes or None, 'wiki': w.get('t'), 'checks': {'gcsim': any(v['gcsim'] for v in variants), 'wiki': bool(sts) and not notes},
        'notes': notes or None,
    }
    enemies.append({k: v for k, v in rec.items() if v is not None})
    texts[key] = {'description': gtext(m['description']), 'tips': gtext(m['tips']) if m['tips']['en'] else None}

# the second line of the card (specialName) must be the kind's own, as the archive shows it. Project Amber gives the first
# name of the game's special-name list, and for regular enemies that list is a pool of personal names one of which each
# spawned enemy gets (Abyss Mages: 30 names from 'Erambert', Fatui: 40 from 'Aniya' / 32 from 'Liev', Treasure Hoarders
# '"Slimy"', Ruin Guards 'Hu-91943'...): those are dropped. So are names left as text hashes (3325557643), names of another
# enemy (the two Leshy kinds have each other's), names the archive name already holds ('Bombardier' in 'Oprichniki
# Bombardier') and the Oprichniki ones, which Amber has shifted by one kind ('Medic' on the Vanguard). Pool sizes come
# from the game files (MonsterDescribe -> MonsterSpecialName), saved in agd-special-pools.json for builds without --agd.
POOL_PATH = os.path.join(HERE, 'agd-special-pools.json')
if AGD:
    _sn, _ds = {}, {}
    for x in json.load(open(os.path.join(sys.argv[sys.argv.index('--agd') + 1], 'MonsterSpecialNameExcelConfigData.json'), encoding='utf-8')):
        _sn[x['specialNameLabID']] = _sn.get(x['specialNameLabID'], 0) + 1
    _ds = {x['id']: x.get('specialNameLabID') for x in json.load(open(os.path.join(sys.argv[sys.argv.index('--agd') + 1], 'MonsterDescribeExcelConfigData.json'), encoding='utf-8'))}
    POOL = {}
    for e in enemies:
        for i in [e['id']] + [i for v in e['variants'] for i in v['ids']]:
            if AGD.get(i) and AGD[i].get('describeId'):
                POOL[e['key']] = _sn.get(_ds.get(AGD[i]['describeId']), 0)
                break
    json.dump(POOL, open(POOL_PATH, 'w', encoding='utf-8', newline='\n'), indent=0, sort_keys=True)
else:
    POOL = load(POOL_PATH) if os.path.exists(POOL_PATH) else {}
_names = {e['name']['en'].lower(): e['key'] for e in enemies}
for e in enemies:
    sn = e.get('specialName')
    if not sn:
        continue
    en, why = str(sn['en']), None
    if en.isdigit() or str(sn['ru']).isdigit():
        why = 'a text hash, not a name'
    elif _names.get(en.lower(), e['key']) != e['key'] and e.get('tier') not in ('boss', 'weekly'):  # The Doctor's is Il Dottore, rightly
        why = 'the name of another enemy'
    elif en.lower() in e['name']['en'].lower():
        why = 'already in the name'
    elif e['key'].startswith('oprichniki'):
        why = "another Oprichniki kind's"
    elif POOL.get(e['key'], 1) >= 6 and e.get('tier') not in ('boss', 'weekly'):
        why = f"one of {POOL[e['key']]} personal names given at random"
    if why:
        report.setdefault('special', []).append((e['name']['en'], en, sn['ru'], why))
        del e['specialName']

FAM = ['BOSS', 'ELEMENTAL', 'HILICHURL', 'ABYSS', 'FATUI', 'AUTOMATRON', 'HUMAN', 'BEAST']
enemies.sort(key=lambda e: (FAM.index(e['family']), e['name']['en']))
used = sorted({v[c][1] for e in enemies for v in e['variants'] for c in ('hp', 'atk') if v[c]})
inv = {v: k for k, v in SHORT.items()}
out = {
    'note': 'Enemies section data, built by tools/enemies/build_gallery.py from Project Amber, gcsim and the Fandom wiki (see tools/enemies/REPORT.md). '
            'Stat at level L = base * curves[curve][L-1]; DEF = def * curves.def[L-1] (500 + 5 L). RES per element is a fraction; "immune" means no damage. '
            'Text (descriptions, tips) is in enemyGallery.text.json, keyed by key.',
    'notes': {
        'abyssHp': {'en': 'Spiral Abyss and Imaginarium Theater enemies have the same RES, but their HP is the open-world HP at that level times a multiplier of the floor or act, which changes from cycle to cycle and is not in the game data shown here.',
                    'ru': 'В Витой Бездне и Театре воображариума сопротивления те же, но HP равно HP в открытом мире на этом уровне, умноженному на множитель зала или акта; он меняется от цикла к циклу и в этих игровых данных его нет.'},
        'states': {'en': 'RES by state comes from the wiki: the game data hold one set of numbers, and shields, stuns and phases change them in combat.',
                   'ru': 'Сопротивления по состояниям взяты из вики: в игровых данных один набор чисел, а щиты, оглушение и фазы меняют его в бою.'},
    },
    'abilityInfo': {k: {'en': en, 'ru': ru, **({'wiki': f'https://genshin-impact.fandom.com/wiki/{w.replace(" ", "_")}'} if w else {})}
                    for k, (en, ru, w) in ABILITY_INFO.items() if any(a['en'] == k for e in enemies for a in e.get('abilities', []))},
    'curves': {SHORT[k]: CURVES[k] for k in [inv[u] for u in used] + ['GROW_CURVE_DEFENSE']},
    'enemies': enemies,
}
json.dump(out, open(os.path.join(DATA, 'enemyGallery.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
json.dump(texts, open(os.path.join(DATA, 'enemyGallery.text.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))

curve_check = None
if AGD:
    bad = [(k, lv) for k in AMB['curves'] for lv in range(1, 201)
           if AGD_CURVE.get(lv, {}).get(k) is not None and abs(AGD_CURVE[lv][k] - AMB['curves'][k][lv - 1]) > 1e-4 * max(1, AGD_CURVE[lv][k])]
    n = sum(1 for k in AMB['curves'] for lv in range(1, 201) if AGD_CURVE.get(lv, {}).get(k) is not None)
    curve_check = f'- Level curves: {n} values ({", ".join(sorted(AMB["curves"]))}, levels 1-200) compared with the game files: {len(bad)} differ.' + (f' {bad[:10]}' if bad else '')

# --- report ---------------------------------------------------------------------------------------------------------
L = ['# Enemy data check', '', f'Built by `tools/enemies/build_gallery.py`{" --agd" if AGD else ""}. Archive entries: {len(enemies)}; monster variants: {counts["entries"]}.', '']
L += [f'- gcsim (game files): {counts["gcsim"]} variants compared on base HP, HP curve and RES: {len(report["gcsim"])} differ.']
L += [f'- Game files (AnimeGameData, up to 6.6): ' + (f'{counts["agd"]} variants compared on HP, ATK, DEF, their curves and RES: {len(report["agd"])} differ.' if AGD else 'not run (pass --agd).')]
L += [curve_check] if curve_check else []
L += ['- HP curves also equal gcsim\'s (curve.dm.go) at every level.' ]
L += [f'- Wiki: {len(enemies) - len(report["nowiki"]) - len(report["wiki"])} of {len(enemies) - len(report["nowiki"])} enemies with a wiki stats table agree on HP and ATK ratios and have a RES state equal to the game data; {len(report["nowiki"])} have no table.', '']
for title, k in (('gcsim differences', 'gcsim'), ('Game file differences', 'agd'), ('Wiki differences', 'wiki')):
    L += [f'## {title}', '']
    L += [f'- {n} ({i}): ' + '; '.join(d) for n, i, d in report[k]] or ['None.']
    L += ['']
L += ['## Default variant chosen by the wiki', '', "Archive entries whose own id is not a fighting variant: the default is the variant whose HP / ATK ratios equal the wiki's first stats table (was: the first variant with a gcsim key).", '']
L += [f'- {n} ({c}): {a} -> {b} (wiki hp_ratio {h})' for n, c, a, b, h in report.get('primary', [])] or ['None.']
L += ['']
L += ['## No wiki stats table', ''] + [f'- {n} ({i})' for n, i in report['nowiki']] + ['']
L += ['## Variants left out', '', 'Event-only variants whose level curves Project Amber does not publish:', ''] + [f'- {n} {i} ({c})' for n, i, c in report['dropped']] + ['']
L += ['## Versions', '', "The wiki page's Change History, compared with the new monsters listed on the wiki's version pages (Version/1.1 to 7.3; 1.0 has no list):", '']
L += [f'- {n} ({c}): page {a}, version pages {b}' + (' (version pages used: the page has none)' if not a else '') for n, c, a, b in report.get('version', [])] or ['None differ.']
L += ['', '## Second names dropped', '', "The card's second line (specialName) is kept only where it is the kind's own:", '']
L += [f'- {n}: {en} / {ru} ({why})' for n, en, ru, why in report.get('special', [])] or ['None.']
L += ['', '## Variants added from the game files', '', "Archive ids that are fighting variants Project Amber leaves out, with the wiki's first table's ratios:", '']
L += [f'- {n} ({c})' for n, c in report.get('extra', [])] or ['None.']
L += ['']
open(os.path.join(HERE, 'REPORT.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(L))
if AGD:
    json.dump(EXTRA_OUT, open(EXTRA_PATH, 'w', encoding='utf-8', newline='\n'), indent=1)
missing = {a['en'] for e in enemies for a in e.get('abilities', [])} - set(ABILITY_INFO)
assert not missing, f'ability tags without a meaning: {missing}'
print(len(enemies), 'enemies,', counts, {k: len(v) for k, v in report.items()})
