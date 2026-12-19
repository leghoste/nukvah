"""Game icons for the items tools/import-snap.py adds (Genshin Optimizer has no assets for them yet): the same files
tools/build-assets.py writes, from Enka.Network's copy of the game UI (enka.network/ui/<game file name>.png, the
names listed in Snap.Metadata), cached in .cache/gamedata/enka. Also adds their namecard tones to app/cardTones.ts.

    python -X utf8 tools/build-assets-snap.py [.cache/snap]
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
# build-assets.py's helpers (read, resize, head_crop, tone, strip, frame_weapon, write), without running its main()
_src = open(os.path.join(HERE, 'build-assets.py'), encoding='utf8').read().split('\ndef main')[0]
_argv = sys.argv
sys.argv = sys.argv[:1] + ['-']
exec(compile(_src, 'build-assets.py', 'exec'))  # noqa: S102  (our own file)
import importlib.util  # noqa: E402

sys.argv = _argv
spec = importlib.util.spec_from_file_location('snapimp', os.path.join(HERE, 'import-snap.py'))
snapimp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(snapimp)
SNAP = snapimp.SNAP
CACHE = os.path.join(ROOT, '.cache', 'gamedata', 'enka')  # noqa: F821  (from build-assets.py)


def ui(name):
    os.makedirs(CACHE, exist_ok=True)
    f = os.path.join(CACHE, name + '.png')
    if not os.path.exists(f):
        req = urllib.request.Request(f'https://enka.network/ui/{name}.png', headers={'User-Agent': 'Mozilla/5.0'})
        data = urllib.request.urlopen(req, timeout=60).read()
        open(f, 'wb').write(data)
    return f


def main():
    tones = {}
    for key, cid in snapimp.ITEMS['chars'].items():
        d = snapimp.load('EN', 'Avatar', f'{cid}.json')
        sd = d['SkillDepot']
        icon, side = read(ui(d['Icon'])), read(ui(d['SideIcon']))  # noqa: F821
        write(os.path.join(OUT, 'c', key + '.webp'), resize(icon, 160, 160))  # noqa: F821
        write(os.path.join(OUT, 'cl', key + '.webp'), icon, 86)  # noqa: F821
        write(os.path.join(OUT, 's', key + '.webp'), resize(head_crop(side), 80, 80))  # noqa: F821
        card = read(ui(d['NameCard']['PicturePrefix'] + '_P'))  # noqa: F821
        if card.shape[1] != 840:
            card = resize(card, 840, round(card.shape[0] * 840 / card.shape[1]))  # noqa: F821
        write(os.path.join(OUT, 'n', key + '.webp'), card, 84)  # noqa: F821
        tones[key] = tone(card)  # noqa: F821
        talents = [sd['Skills'][1], sd['EnergySkill']] + sd['Inherents'][:3] + sd['Talents']
        write(os.path.join(OUT, 't', key + '.webp'), strip([ui(x['Icon']) for x in talents], 56), 80)  # noqa: F821
    W = {w['Id']: w for w in snapimp.load('EN', 'Weapon.json')}
    for key, wid in snapimp.ITEMS['weapons'].items():
        w = W[wid]
        write(os.path.join(OUT, 'w', key + '.webp'), resize(read(ui(w['Icon'])), 112, 112))  # noqa: F821
        try:
            art = frame_weapon(read(ui(w['Icon'].replace('UI_EquipIcon_', 'UI_Gacha_EquipIcon_'))), WEAPON_TYPE[w['WeaponType']])  # noqa: F821
        except urllib.error.HTTPError:  # (an event weapon has no wish art: its icon, as build-assets.py does)
            art = read(ui(w['Icon']))  # noqa: F821
        write(os.path.join(OUT, 'wl', key + '.webp'), art, 84)  # noqa: F821
    # the game's slot numbers: 4 flower, 2 plume, 5 sands, 1 goblet, 3 circlet (build-assets.py SLOTS order)
    for key, sid in snapimp.ITEMS['sets'].items():
        files = [ui(f'UI_RelicIcon_{sid}_{n}') for n in (4, 2, 5, 1, 3)]
        write(os.path.join(OUT, 'a', key + '.webp'), strip(files, 72))  # noqa: F821
        write(os.path.join(OUT, 'al', key + '.webp'), strip(files, 160), 84)  # noqa: F821
    p = os.path.join(ROOT, 'web', 'src', 'app', 'cardTones.ts')  # noqa: F821
    src = open(p, encoding='utf8').read()
    for k, v in tones.items():
        src = re.sub(rf"\n  {k}: '#[0-9a-f]+',", '', src)
        src = src.replace('\n}\n', f"\n  {k}: '{v}',\n}}\n")
    open(p, 'w', encoding='utf8', newline='\n').write(src)
    print('icons for', ', '.join(list(snapimp.ITEMS['chars']) + list(snapimp.ITEMS['weapons']) + list(snapimp.ITEMS['sets'])), tones)


WEAPON_TYPE = snapimp.WEAPON_TYPE
main()
