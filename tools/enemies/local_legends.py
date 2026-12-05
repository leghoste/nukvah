"""Local Legends for the Enemies section (Max, 2026-11-30: 'I don't see the lunar slimes and local legends yet').

Local Legends are named, stronger versions of regular enemies (or one-off foes) placed in the open world. They are not
entries in the in-game Living Beings archive, so Project Amber, gcsim and the archive-based gallery do not have them:
the stats here come from one source, the Genshin Impact Fandom wiki (the 'Local Legend' page lists them, each one's
page or its base enemy's page has an 'Enemy Stats' table headed 'Local Legend'). They are marked as such in the data.

Input:  wiki-local-legends.json  the wiki's Local Legend list (items: region, text, target page) and, per page, its
                                 Enemy Stats tables with their headings, infobox and Other Languages (llw).
Names:  English from the wiki list; Russian from the game's achievement for that legend (Project Amber, ru), else the
        wiki page's Other Languages, else a transliteration of a personal name flagged ruChecked: false.
Check:  --agd <AnimeGameData ExcelBinOutput dir> compares every stat block with the game's own monster data
        (MonsterExcelConfigData, up to 6.6): a monster with the same HP / ATK bases and curves and the same RES. Where the
        wiki and the game differ for the legend's own monster (same model as its base enemy, '_02' for '_01'), the game's
        numbers are used. The matches are saved to agd-local-legends.json, so a build without --agd keeps them.
        Blocks the game data cannot confirm (released after 6.6, or no match) are marked source: 'wiki' and the legend
        singleSource: true. nanoka.cc (7.2) was also checked: its monster pages hold archive variants only, no legends.
Output: web/src/data/localLegends.json, portraits in web/public/img/e|el/ll-<key>.webp (from .cache/local-legends,
        made from the wiki's images) and tools/enemies/REPORT-local-legends.md.
Run:    python tools/enemies/local_legends.py"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'namecards'))
DATA = os.path.join(ROOT, 'web', 'src', 'data')
IMG = os.path.join(ROOT, 'web', 'public', 'img')
SRC = os.path.join(ROOT, '.cache', 'local-legends')
load = lambda *p: json.load(open(os.path.join(*p), encoding='utf-8'))

W = load(HERE, 'wiki-local-legends.json')
RU = load(HERE, 'wiki-ru.json')
# Russian names and titles as the game shows them (TextMap RU by exact English string), they win over the wiki/Amber ones
GAME_RU = load(HERE, 'game-ru-local-legends.json')['legends']
GAL = load(DATA, 'enemyGallery.json')
BYKEY = {e['key']: e for e in GAL['enemies']}
HP_UNIT, ATK_UNIT = 13.584, 12.56
EL = ['pyro', 'dendro', 'hydro', 'electro', 'anemo', 'cryo', 'geo', 'physical']
WIKI_EL = {'pyro': 'pyro', 'dendro': 'dendro', 'hydro': 'hydro', 'electro': 'electro', 'anemo': 'anemo', 'cryo': 'cryo', 'geo': 'geo', 'physical': 'phys'}
HP_CURVE = {'1': 'hp', '2': 'hp2', 'env': 'hpEnv'}  # 'env' ratios are the base itself (underwater Fontaine fauna)
ATK_CURVE = {'1': 'atk', '2': 'atk2'}
REGION = {
    'Mondstadt': ('Мондштадт', 'ThemeMondstadt'), 'Liyue': ('Ли Юэ', 'ThemeLiyue'), 'Fontaine': ('Фонтейн', 'ThemeFontaine'),
    'Natlan': ('Натлан', 'ThemeNatlan'), 'Nod-Krai': ('Нод-Край', 'ThemeNodKrai'),
    'Temple of Space': ('Храм пространства', 'ThemeMondstadtWatchtower'), 'Snezhnaya': ('Снежная', 'ThemeSnowWings'),
}
STATE_RU = {  # states the archive's tables never had (the wiki's own words, translated here)
    'Normal': 'Обычное', 'During Cooking': 'Во время готовки', 'Satisfied': 'Сытый', 'Stunned': 'Оглушение',
    'Light-Gathering and Paralyzed': 'Сбор света и паралич', 'Charging/Entering Battle': 'Зарядка / вступление в бой',
    'Grappling': 'Захват', 'Thunderous Rebuke': 'Громовой упрёк', 'Unshielded': 'Без щита', 'Shielded': 'Под щитом',
    'shielded': 'Под щитом', 'Invisible': 'Невидимость', 'Horns Ignited': 'Рога горят', 'Unfilled Fury Bar': 'Шкала ярости не заполнена',
    'Mirage Hats': 'Шляпы-миражи', 'Paralyzed': 'Паралич', 'After Almighty Bombardment': 'После всесокрушающей бомбардировки',
    'Weakened': 'Ослабление', 'Recovered': 'Восстановление', 'Diminished': 'Уменьшение', 'Base': 'Обычное',
    'Beginning of Fight/With Ancestral Spirit': 'Начало боя / с духом предков', 'During kuuvahki connection': 'Во время связи куувяки',
    'Scorched': 'Опалённый', 'Gigantification State': 'Гигантизм', 'During Arrow Shower': 'Во время ливня стрел',
    'Convergence Field': 'Поле схождения', 'Beginning of Fight': 'Начало боя',
}
LABEL_RU = {'Local Legend': 'Местная легенда', 'Stats': 'Местная легенда', 'Local Legend (Cryo)': 'Местная легенда (Крио)',
            'Local Legend (Pyro)': 'Местная легенда (Пиро)', '"Battlegoat"': '«Боевой козёл»', '"Ironclaw"': '«Железный коготь»'}

# item order = the wiki list's order. key, en, ru, where ru comes from ('ach' achievement, 'wiki' Other Languages, 'tr'
# transliteration, None = no Russian name found), wiki page, the stats tables to read (None = none on the wiki), base
# gallery key (the regular enemy it is a version of), portrait ('base' = the base enemy's archive icon, else a wiki file)
A, WK, TR = 'ach', 'wiki', 'tr'
LL = [
    ('churldric', 'Churldric', 'Чурльдрик', WK, 'Churldric', ['Stats'], None, 'Enemy Churldric'),
    ('rulersofthechizhangmountains', 'Rulers of the Chizhang Mountains', 'Владыки гор Чичжан', A, 'Geovishap', ['Local Legend (Cryo)', 'Local Legend (Pyro)'], 'geovishap', 'base'),
    ('dobharcu', 'Dobharcu, Lord of the Hidden', 'Владыка отшельников: Доварху', A, 'Blubberbeast', ['Local Legend'], 'blubberbeast', 'base'),
    ('fadingveteran', 'Fading Veteran', 'Угасающий старый солдат', A, 'Blubberbeast', ['Local Legend'], 'blubberbeast', 'base'),
    ('fairyknighttwins', 'The Fairy Knight Twins', 'Волшебные рыцари-близнецы', A, "Hunter's Ray", ['Local Legend'], 'huntersray26151101', 'base'),
    ('swordsofthegorge', 'Swords of the Gorge', 'Меч ущелья', A, "Hunter's Ray", ['Local Legend'], 'huntersray26151101', 'base'),
    ('ironviscount', 'Iron Viscount', 'Железный виконт', A, 'Sternshield Crab', ['Local Legend'], 'sternshieldcrab', 'base'),
    ('oceancircuitjudge', 'Ocean Circuit Judge', 'Окружной судья океана', A, 'Sternshield Crab', ['Local Legend'], 'sternshieldcrab', 'base'),
    ('luachrathebrilliant', 'Luachra the Brilliant', 'Лиахра Блистательная', A, 'Cherubic Sea Hare', ['Local Legend'], 'cherubicseahare', 'base'),
    ('chassanion', 'Chassanion', 'Шассанион', A, 'Hat Jellyfish', ['Local Legend'], 'hatjellyfish26154201', 'base'),
    ('magebladecorrouge', 'Mageblade Corrouge', 'Магический меч Круж', A, 'Hat Jellyfish', ['Local Legend'], 'hatjellyfish26154201', 'base'),
    ('ninianneofthelake', 'Ninianne of the Lake', 'Дева озера Нинианна', A, 'Tainted Water-Splitting Phantasm', ['Local Legend'], 'taintedwatersplittingphantasm', 'base'),
    ('vivianneofthelake', 'Vivianne of the Lake', 'Дева озера Вивианна', A, 'Tainted Water-Spouting Phantasm', ['Local Legend'], 'taintedwaterspoutingphantasm', 'base'),
    ('yseut', 'Yseut', 'Изольт', A, 'Frost Operative', ['Local Legend'], 'frostoperative', 'base'),
    ('deianeiraofsnezhevna', 'Deianeira of Snezhevna', 'Деянейра Снежневна', A, 'Wind Operative', ['Local Legend'], 'windoperative', 'base'),
    ('automatedsupercomputingfieldgenerator', 'Automated Supercomputing Field Generator', 'Автоматический генератор полей сверхвычислений', A, 'Arithmetic Enhancer Mek', ['Local Legend'], 'arithmeticenhancermek', 'base'),
    ('liam', 'Liam', 'Лиям', A, 'Liam', ['Stats'], None, 'Enemy Liam'),
    ('rockyavildsen', 'Rocky Avildsen', 'Роки Авилдсен', A, 'Rocky Avildsen', ['Stats'], None, 'Enemy Rocky Avildsen'),
    ('cineas', 'Cineas', 'Киней', A, 'Primordial Bathysmal Vishap', ['Local Legend'], 'primordialbathysmalvishap', 'base'),
    ('heneverdies', '"He Never Dies"', '«Никогда Не Умирающий»', A, '"He Never Dies"', ['Stats'], None, 'Enemy He Never Dies'),
    ('ichcahuipillisaegis', '"Ichcahuipilli\'s Aegis"', '«Покровительство Ичкауипильи»', A, 'Foliar-Swift Wayob Manifestation', ['Local Legend'], 'foliarswiftwayobmanifestation', 'base'),
    ('atlatlsblessing', '"Atlatl\'s Blessing"', '«Благословение Атлатль»', A, 'Rock-Cavernous Wayob Manifestation', ['Local Legend'], 'rockcavernouswayobmanifestation', 'base'),
    ('cihuacoatlofchimericbone', 'Cihuacoatl of Chimeric Bone', 'Сиуакоатль Химерной Кости', A, 'Yumkasaurus Warrior: Flowing Skyfire', ['Local Legend'], 'yumkasauruswarriorflowingskyfire', 'base'),
    ('tlatzacuilotl', '"Tlatzacuilotl"', '«Тлатцакуилотль»', A, 'Tepetlisaurus Warrior: Rockbreaker Blade', ['Local Legend'], 'tepetlisauruswarriorrockbreakerblade', 'base'),
    ('chimallisshade', '"Chimalli\'s Shade"', '«Тень Чимальи»', A, 'Flow-Inverted Wayob Manifestation', ['Local Legend'], 'flowinvertedwayobmanifestation', 'base'),
    ('ironbeard', '"Ironbeard"', 'Железная Борода', A, 'Qucusaurus Warrior: Heartstar Hammer', ['Local Legend'], 'qucusauruswarriorheartstarhammer', 'base'),
    ('potapossolidarity', '"Potapo\'s Solidarity"', 'Солидарность Потапо', A, 'Biting-Cold Wayob Manifestation', ['Local Legend'], 'bitingcoldwayobmanifestation', 'base'),
    ('tupayosaid', '"Tupayo\'s Aid"', 'Содействие Тупайо', A, 'Burning-Aflame Wayob Manifestation', ['Local Legend'], 'burningaflamewayobmanifestation', 'base'),
    ('spiritofthefallendawnstar', '"Spirit of the Fallen Dawnstar"', 'Дух Упавшей Утренней Звезды', A, 'Iktomisaurus', ['Local Legend'], 'iktomisaurus', 'base'),
    ('tupuslushness', '"Tupu\'s Lushness"', '«Буйство Тупу»', A, 'Thundering Wayob Manifestation', ['Local Legend'], 'thunderingwayobmanifestation', 'base'),
    ('reji', 'Reji', 'Реджи', A, 'Tatankasaurus Warrior: Spiritlight Chaser', [1], 'tatankasauruswarriorspiritlightchaser', 'base'),
    ('sapphoamidstthewaves', '"Sappho Amidst the Waves"', '«Сапфо Среди Волн»', A, 'Koholasaurus Warrior: Waveshuttler', ['Local Legend'], 'koholasauruswarriorwaveshuttler', 'base'),
    ('cocijo', 'Cocijo', 'Косихо', A, 'Cocijo', ['Local Legend'], None, 'Enemy Cocijo'),
    ('polychrometristarsvasily', 'Polychrome Tri-Stars: Vasily', 'Три полихромные звезды: Василий', A, 'Fatui Skirmisher - Pyroslinger Bracer', ['Local Legend'], 'fatuiskirmisherpyroslingerbracer', 'base'),
    ('polychrometristarssidorenko', 'Polychrome Tri-Stars: Sidorenko', 'Три полихромные звезды: Сидоренко', TR, 'Fatui Skirmisher - Cryogunner Legionnaire', ['Local Legend'], 'fatuiskirmishercryogunnerlegionnaire', 'base'),
    ('polychrometristarsnomokonov', 'Polychrome Tri-Stars: Nomokonov', 'Три полихромные звезды: Номоконов', TR, 'Fatui Skirmisher - Electrohammer Vanguard', ['Local Legend'], 'fatuiskirmisherelectrohammervanguard', 'base'),
    ('balachko', '"Balachko"', '«Балачко»', A, 'Fatui Pyro Agent', ['Local Legend'], 'fatuipyroagent', 'base'),
    ('bronzelock', '"Bronzelock"', 'Бронзовый Замок', A, 'Ruin Drake: Earthguard', ['Local Legend'], 'ruindrakeearthguard', 'base'),
    ('rilai', 'Rilai', 'Рилай', A, 'Iktomisaurus Warrior: Cryocrystal_Cannon', ['Local Legend'], 'iktomisauruswarriorcryocrystalcannon', 'base'),
    ('thepeak', 'The Peak', '«Пик»', A, 'The Peak', ['Stats'], None, 'Enemy The Peak'),
    ('battlegoatandironclaw', '"Battlegoat" and "Ironclaw"', '«Боевой козёл» и «Железный коготь»', A, '"Battlegoat" and "Ironclaw"', ['"Battlegoat"', '"Ironclaw"'], None, 'Enemy Battlegoat'),
    ('infinitesimal', '"Infinitesimal"', '«Ничтожный»', A, 'Eroding Avatar of Lava', ['Local Legend'], 'erodingavataroflava', 'base'),
    ('thelastsurvivoroftenochtzitoc', 'The Last Survivor of Tenochtzitoc', '«Последний выживший из Теночцитока»', A, 'The Last Survivor of Tenochtzitoc (Local Legend)', ['Local Legend'], None, 'Enemy The Last Survivor of Tenochtzitoc'),
    ('sigurd', 'Sigurd', 'Сигурд', TR, 'Sigurd (Local Legend)', ['Local Legend'], None, 'Enemy Sigurd'),
    ('crabtsar', 'Crab Tsar', 'Царский краб', WK, 'Crab Tsar', ['Local Legend'], None, 'Enemy Crab Tsar'),
    ('raskolnikov', 'Raskolnikov', 'Раскольников', TR, 'Oprichniki Fireblade Shock Trooper', ['Local Legend'], 'oprichnikifirebladeshocktrooper', 'base'),
    ('hexadecatonicmandragora', 'Hexadecatonic Mandragora', 'Шестнадцатикратная мандрагора', WK, 'Hexadecatonic Mandragora', ['Local Legend'], None, 'Enemy Hexadecatonic Mandragora'),
    ('thehomesicklonewolf', '"The Homesick Lone Wolf"', 'Тоскующий по родине волк-одиночка', WK, '"The Homesick Lone Wolf"', ['Local Legend'], None, 'Enemy The Homesick Lone Wolf'),
    ('hiljetta', 'Hiljetta', 'Хильетта', WK, 'Hiljetta (Local Legend)', ['Local Legend'], None, 'NPC Hiljetta'),
    ('prismslime', 'Prism Slime', 'Призматический слайм', WK, 'Prism Slime', ['Local Legend'], None, 'Enemy Prism Slime'),
    ('mushteshir', 'Mushteshir', 'Муштешир', TR, 'Mushteshir', ['Local Legend'], 'precursorssecretsourcematrixofoverseernetwork', 'base'),
    ('mahavasudevayaputra', '"Maha Vasudevayaputra"', '«Маха Васудеваяпутра»', TR, 'Grounded Geoshroom', ['Local Legend'], 'groundedgeoshroom', 'base'),
    ('churin', 'Churin', 'Чурин', WK, 'Churin', ['Local Legend'], None, 'Enemy Churin'),
    ('bandersnatch', 'Bandersnatch', 'Бандерснэтч', TR, 'Chimeric Burrowbeast', ['Local Legend'], 'chimericburrowbeast', 'base'),
    ('furiosa', 'Furiosa', 'Фуриоза', TR, 'Voywolf Hunter', ['Local Legend'], 'voywolfhunter', 'Enemy Furiosa'),
    ('elderblighttree', 'Elder Blighttree', None, None, 'Rugged Elder Leshy', None, 'ruggedelderleshy', 'base'),
    ('rowdybeasthost', 'Rowdy Beast Host', 'Шумная стая', WK, 'Rowdy Beast Host', None, None, 'Enemy Rowdy Beast Host'),
    ('rowdybeasthostverkhovensky', 'Rowdy Beast Host: Verkhovensky', 'Шумная стая: Верховенский', TR, 'Leomastiff Guard', None, 'leomastiffguard', 'base'),
    ('rowdybeasthostvarvara', 'Rowdy Beast Host: Varvara', 'Шумная стая: Варвара', TR, 'Long-Eared Striker', None, 'longearedstriker', 'base'),
    ('rowdybeasthoststavrogin', 'Rowdy Beast Host: Stavrogin', 'Шумная стая: Ставрогин', TR, 'Channel Contact', None, 'channelcontact', 'base'),
    ('ancientironquill', 'Ancient Ironquill', 'Древний железный ёж', WK, 'Ancient Ironquill', ['Stats'], None, 'Enemy Ancient Ironquill'),
]
MEMBERS = {  # a pair fought together: their own names, as the wiki's list gives them
    'rulersofthechizhangmountains': ['Yiji', 'Tianyu'], 'fairyknighttwins': ['Angelica', 'Medoro'], 'swordsofthegorge': ['Murgleis', 'Cortana'],
}
SHARED = {'Blubberbeast', "Hunter's Ray", 'Sternshield Crab', 'Hat Jellyfish'}  # one 'Local Legend' table for two legends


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
    out = {}
    for p in split_top(block.strip()[2:-2])[1:]:
        if '=' in p:
            k, v = p.split('=', 1)
            v = re.sub(r'<!--[\s\S]*?-->', '', v).strip()
            if v:
                out[k.strip()] = v
    return out


def clean(s):
    s = re.sub(r'<nowiki>(.*?)</nowiki>', r'\1', s)
    s = re.sub(r'\{\{Color\|[^|}]*\|([^}]*)\}\}', r'\1', s)
    s = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', s)
    return re.sub(r"'''?", '', s).strip()


def pct(v):
    v = v.replace('&minus;', '-').replace('−', '-').strip()
    if 'mmune' in v:
        return 'immune'
    m = re.match(r'^(-?[\d.]+)\s*%$', v)
    return round(float(m.group(1)) / 100, 4) if m else None


def res_rows(st, gaps):
    rows = []
    for i in [''] + [str(k) for k in range(2, 8)]:
        if i and not st.get('res' + i):
            continue
        r = {el: pct(st.get(f'{w}_res{i}', st.get(f'resglobal{i}', '10%'))) for el, w in WIKI_EL.items()}
        title = clean(st.get('res1', 'Base') if not i else st['res' + i])
        ru = RU['states'].get(title) or STATE_RU.get(title)
        if not ru:
            gaps.append(title)
        rows.append({'state': {'en': title, 'ru': ru or title}, 'res': r})
    return rows


# the wiki's stat-table notes have no Russian text; the card shows a note in RU as soon as it is in this map
NOTE_RU = {'Gains 120% RES to absorbed element.': 'Получает +120% сопротивления к поглощённому элементу.'}


def stat_block(st, label, gaps):
    ht, at = st.get('hp_type', '1'), st.get('atk_type', '1')
    if ht not in HP_CURVE:
        return None
    hr, ar = float(st['hp_ratio']), float(st['atk_ratio'])
    rows = res_rows(st, gaps)
    out = {'label': {'en': label, 'ru': LABEL_RU.get(label, label)},
           'hp': [round(hr * (1 if ht == 'env' else HP_UNIT), 4), HP_CURVE[ht]], 'atk': [round(ar * ATK_UNIT, 4), ATK_CURVE[at]],
           'def': 500, 'res': rows[0]['res']}
    if len(rows) > 1:
        out['states'] = rows
    note = st.get('note')
    if note and not st.get('hide_notes'):
        out['note'] = {'en': clean(note), 'ru': NOTE_RU.get(clean(note))}
    return out


def check_parser():
    """the same reading of the wiki's tables, run on base enemies' 'Normal' tables, must give the archive's own numbers"""
    ok, bad = 0, []
    wiki_to_key = {e.get('wiki'): e['key'] for e in GAL['enemies']}
    for page, p in W['llw'].items():
        key = wiki_to_key.get(page) or wiki_to_key.get(page.replace('_', ' '))
        for t in p['tables']:
            if key and t['h'] == 'Normal':
                b = stat_block(tparams(t['t']), 'Normal', [])
                vs = BYKEY[key]['variants']
                hit = any(abs(v['hp'][0] - b['hp'][0]) < 0.02 and v['hp'][1] == b['hp'][1] and abs(v['atk'][0] - b['atk'][0]) < 0.02
                          and v['atk'][1] == b['atk'][1] for v in vs)
                ok += hit
                if not hit:
                    bad.append(f"{page}: wiki {b['hp']} {b['atk']}, archive {[(v['hp'], v['atk']) for v in vs][:3]}")
    return ok, bad


AGD_SH = {'GROW_CURVE_HP': 'hp', 'GROW_CURVE_HP_2': 'hp2', 'GROW_CURVE_HP_ENVIRONMENT': 'hpEnv', 'GROW_CURVE_ATTACK': 'atk', 'GROW_CURVE_ATTACK_2': 'atk2'}
AGD_RES = ['fireSubHurt', 'grassSubHurt', 'waterSubHurt', 'elecSubHurt', 'windSubHurt', 'iceSubHurt', 'rockSubHurt', 'physicalSubHurt']


def agd_monsters(path):
    out = []
    for x in json.load(open(os.path.join(path, 'MonsterExcelConfigData.json'), encoding='utf-8')):
        cv = {c['type']: AGD_SH.get(c['growCurve'], c['growCurve']) for c in x['propGrowCurves']}
        out.append({'id': x['id'], 'name': x['monsterName'], 'hp': [x['hpBase'], cv.get('FIGHT_PROP_BASE_HP')],
                    'atk': [x['attackBase'], cv.get('FIGHT_PROP_BASE_ATTACK')], 'res': {e: round(x[k], 4) for e, k in zip(EL, AGD_RES)}})
    return out


def res_fits(b, r):  # the game's one RES set equals one of the wiki's states (or its base row)
    rows = [b['res']] + [st['res'] for st in b.get('states', [])]
    return any(all(row[e] == 'immune' or abs(row[e] - r[e]) < 1e-6 for e in EL) for row in rows)


def game_match(b, base, mons):
    """(ids, None) when the game has a monster with this block's numbers; (None, monster) when the legend's own monster
    (its base enemy's model, another number) has other HP / ATK; (None, None) when the game data do not have it"""
    same = lambda a, c: c[1] == a[1] and abs(c[0] - a[0]) < 0.02
    hit = [m for m in mons if same(b['hp'], m['hp']) and same(b['atk'], m['atk']) and res_fits(b, m['res'])]
    byid = {m['id']: m for m in mons}
    own = {i for v in BYKEY[base]['variants'] for i in v['ids']} if base else set()
    stems = {re.sub(r'_\d+$', '', byid[i]['name']) for i in own if i in byid}
    if hit:  # several species can share numbers (Fontaine's crab, sea hare and jellyfish legends): keep the base enemy's model
        mine = [m for m in hit if re.sub(r'_\d+$', '', m['name']) in stems]
        return sorted(m['id'] for m in (mine or hit)), None
    if base:
        alt = [m for m in mons if m['id'] not in own and re.sub(r'_\d+$', '', m['name']) in stems and m['hp'][1] == b['hp'][1]
               and m['atk'][1] == b['atk'][1] and res_fits(b, m['res']) and m['hp'][0] > 3 * max(byid[i]['hp'][0] for i in own if i in byid)]
        if len(alt) == 1:
            return None, alt[0]
    return None, None


def main():
    from enemy_themes import pick
    items = W['items']
    assert len(items) == len(LL) == 61, (len(items), len(LL))  # LL[i] <-> the wiki list's item i
    gaps, out, report = [], [], {'nostats': [], 'ru': [], 'shared': [], 'game': [], 'fixed': [], 'wiki': []}
    cache = os.path.join(HERE, 'agd-local-legends.json')
    mons = agd_monsters(sys.argv[sys.argv.index('--agd') + 1]) if '--agd' in sys.argv else None
    saved = load(cache) if os.path.exists(cache) and not mons else {}
    matches = {}
    it = iter(items)
    for key, en, ru, ru_src, page, tables, base, img in LL:
        item = next(it)
        region = item['region']
        title = item['text'].split(' — ', 1)[1].strip() if ' — ' in item['text'] else None
        p = W['llw'][page]
        stats = None
        if tables:
            stats = []
            for h in tables:
                t = p['tables'][h] if isinstance(h, int) else next(t for t in p['tables'] if t['h'] == h)
                b = stat_block(tparams(t['t']), 'Local Legend' if isinstance(h, int) else h, gaps)
                if not b:
                    continue
                mk = f"{key}#{len(stats)}"
                if mons is not None:
                    ids, fix = game_match(b, base, mons)
                    matches[mk] = {'ids': ids} if ids else ({'fix': fix} if fix else {})
                m = matches.get(mk) if mons is not None else saved.get(mk, {})
                if m and m.get('ids'):
                    b = {**b, 'source': 'game', 'ids': m['ids']}
                    report['game'].append(f"{en} ({b['label']['en']}): {m['ids']}")
                elif m and m.get('fix'):
                    f = m['fix']
                    report['fixed'].append(f"{en} ({b['label']['en']}): wiki HP {b['hp']} ATK {b['atk']}, game {f['id']} {f['name']} HP {f['hp']} ATK {f['atk']}: the game's numbers are used")
                    b = {**b, 'hp': [round(f['hp'][0], 4), f['hp'][1]], 'atk': [round(f['atk'][0], 4), f['atk'][1]], 'source': 'game', 'ids': [f['id']],
                         'wikiDiffers': {'hp': b['hp'], 'atk': b['atk']}}
                else:
                    b = {**b, 'source': 'wiki'}
                    report['wiki'].append(f"{en} ({b['label']['en']})")
                stats.append(b)
        else:
            report['nostats'].append(en)
        if page in SHARED:
            report['shared'].append(en)
        if ru_src != A and ru_src != WK:
            report['ru'].append(f'{en}: ' + (f'{ru} (transliterated)' if ru else 'no Russian name found, shown in English'))
        b = BYKEY.get(base) if base else None
        theme = (pick(b) if b else None)
        if key == 'prismslime':
            theme = ('ThemeVastness', "Celebration: Vastness: a slime, like every slime (Max's pick for slimes)")
        if not theme:
            theme = (REGION[region][1], f'{region}, where it is fought')
        rec = {
            'key': key, 'name': {'en': en, 'ru': GAME_RU.get(key, {}).get('name') or ru or en},
            **({'ruChecked': False} if ru_src not in (A, WK) and not GAME_RU.get(key, {}).get('name') else {}),
            'title': {'en': title, 'ru': GAME_RU.get(key, {}).get('title')} if title else None, 'members': MEMBERS.get(key),
            'region': {'en': region, 'ru': REGION[region][0]}, 'base': base, 'wiki': page.replace('_', ' '),
            'img': f'e/{base}.webp' if img == 'base' else f'e/ll-{key}.webp',
            'imgLarge': f'el/{base}.webp' if img == 'base' else f'el/ll-{key}.webp',
            'stats': stats, 'theme': list(theme),
            'singleSource': True if (not stats or any(b['source'] == 'wiki' for b in stats)) else None,
        }
        out.append({k: v for k, v in rec.items() if v is not None})
    assert next(it, None) is None
    if mons is not None:
        json.dump(matches, open(cache, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    # portraits drawn from the wiki's images
    from PIL import Image
    made = 0
    for key, en, ru, ru_src, page, tables, base, img in LL:
        if img == 'base':
            continue
        im = Image.open(os.path.join(SRC, img + '.webp')).convert('RGBA')
        im.save(os.path.join(IMG, 'el', f'll-{key}.webp'), 'WEBP', quality=85, method=6)
        im.resize((128, 128), Image.LANCZOS).save(os.path.join(IMG, 'e', f'll-{key}.webp'), 'WEBP', quality=85, method=6)
        made += 1
    res = {
        'note': 'Local Legends, built by tools/enemies/local_legends.py from the Genshin Impact Fandom wiki (one source: they are not in the '
                'in-game archive, so Project Amber and gcsim do not list them). Same stat model as enemyGallery.json: stat at level L = '
                'base * enemyGallery.curves[curve][L-1]. stats is null where the wiki has no Local Legend stats table. '
                'source: game = the game files (up to 6.6) have a monster with these numbers (ids); wiki = only the wiki has them. '
                'singleSource: the legend has wiki-only numbers or none. '
                'ruChecked: false = the Russian name is a transliteration, not the game\'s text. title.ru is not known yet.',
        'legends': out,
    }
    json.dump(res, open(os.path.join(DATA, 'localLegends.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    ok, bad = check_parser()
    L = ['# Local Legends check', '', f'Built by `tools/enemies/local_legends.py`. Legends: {len(out)} (the wiki list has 61 items; '
         '"Battlegoat" and "Ironclaw" are one item there and one entry here, with two stat blocks). Regions: ' +
         ', '.join(f"{r} {sum(1 for o in out if o['region']['en'] == r)}" for r in REGION) + '.', '',
         'One source only: the wiki. The way its tables are read was checked on the base enemies\' "Normal" tables against the archive '
         f'data the gallery uses (Project Amber, matched by gcsim and the game files): {ok} agree, {len(bad)} differ.', '']
    L += [f'- {b}' for b in bad]
    L += ['', f'## Confirmed by the game files ({len(report["game"])} stat blocks)', '',
          "AnimeGameData MonsterExcelConfigData (up to 6.6): a monster with the same HP and ATK bases, the same curves and RES equal to one of the wiki's states.", '']
    L += [f'- {x}' for x in report['game']]
    L += ['', f'## Wiki and game files differ ({len(report["fixed"])})', ''] + ([f'- {x}' for x in report['fixed']] or ['None.'])
    L += ['', f'## Wiki only ({len(report["wiki"])} stat blocks)', '', 'Released after 6.6 (the game files stop there) or no matching monster; nanoka.cc (7.2) lists archive variants only. Marked source: wiki / singleSource.', '']
    L += [f'- {x}' for x in report['wiki']]
    L += ['', f'## No Local Legend stats on the wiki ({len(report["nostats"])})', ''] + [f'- {n}' for n in report['nostats']]
    L += ['', f'## Stats shared on the wiki ({len(report["shared"])})', '', 'The base page has one "Local Legend" table for the two legends found on it:', ''] + [f'- {n}' for n in report['shared']]
    L += ['', f'## Russian names not from the game ({len(report["ru"])})', '', 'Achievements name the legends of Mondstadt to Natlan; the ones after have no achievement and no Russian name on the wiki:', ''] + [f'- {n}' for n in report['ru']]
    L += ['', '## Russian titles', '', 'The epithets after the names ("Ladler of Broth") are English only: no Russian source found yet.', '']
    L += ['## States without a translation', ''] + ([f'- {s}' for s in sorted(set(gaps))] or ['None.']) + ['']
    open(os.path.join(HERE, 'REPORT-local-legends.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(L))
    print(len(out), 'legends,', made, 'portraits; parser check', ok, 'ok', len(bad), 'differ;', {k: len(v) for k, v in report.items()}, 'state gaps', sorted(set(gaps)))


if __name__ == '__main__':
    main()
