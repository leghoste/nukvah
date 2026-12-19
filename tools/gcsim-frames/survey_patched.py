"""Measure characters of our gcsim build (tools/gcsim-patches) the way data/gcsim-frames-survey.json was measured on
gcsim.app: each sequence alone on a fresh character, per action [action, expected frames, actual frames (with hitlag),
hitlag frames, "offset.abilIndex ..."]. Runs the gcsim CLI from .cache/gcsim (bash tools/build-gcsim.sh checks it out).
usage: python tools/gcsim-frames/survey_patched.py <gcsim key> <weapon> [<gcsim key> <weapon> ...]"""
import json, os, re, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
GCSIM = os.path.join(HERE, '..', '..', '.cache', 'gcsim')
SURVEY = os.path.join(HERE, 'data', 'gcsim-frames-survey.json')
SEQ = {'bow': ['attack:6', 'skill', 'skill[hold=1]', 'burst', 'skill, attack:6', 'aim', 'attack, aim', 'dash', 'jump', 'burst, attack:6'],
       'other': ['attack:6', 'attack, charge', 'skill', 'skill[hold=1]', 'burst', 'skill, attack:6', 'dash', 'jump', 'burst, attack:6']}
ENDED = re.compile(r'(\S+) from (\d+) ended, time passed: (\d+) \(actual: (\d+)\)')

def run(key, weapon, seq):
    cfg = f'''{key} char lvl=90/90 cons=0 talent=9,9,9;
{key} add weapon="{weapon}" refine=1 lvl=90/90;
{key} add stats atk=311 atk%=0.466 cr=0.311 hp=4780;
options iteration=1 swap_delay=12;
energy every interval=1,2 amount=100;
target lvl=100 resist=0.1 pos=0,2.4;
active {key};
{key} {seq};
'''
    d = tempfile.mkdtemp()
    open(os.path.join(d, 'c.txt'), 'w').write(cfg)
    subprocess.run(['go', 'run', './cmd/gcsim', '-c', os.path.join(d, 'c.txt'), '-sample', os.path.join(d, 's'), '-gz=false'],
                   cwd=GCSIM, capture_output=True, check=True)
    return json.load(open(os.path.join(d, 's')))['logs']

survey = json.load(open(SURVEY))
args = sys.argv[1:]
for key, weapon in zip(args[::2], args[1::2]):
    bow = 'aim' in run(key, weapon, 'aim')[1]['msg'] if False else weapon in ('favoniuswarbow', 'slingshot', 'huntersbow', 'thestringless')
    abil, seqs = [], {}
    for seq in SEQ['bow' if bow else 'other']:
        logs = run(key, weapon, seq)
        acts, dmg = [], []
        for l in logs:
            if l['event'] == 'hitlag' and (m := ENDED.match(l['msg'])):
                acts.append([m.group(1), int(m.group(2)), int(m.group(3)), int(m.group(4))])
            elif l['event'] == 'damage' and l.get('logs', {}).get('abil'):
                dmg.append((l['frame'], l['logs']['abil']))
        rows = []
        for a, start, exp, act in acts:
            hits = []
            for f, ab in dmg:
                if start <= f < start + act:
                    if ab not in abil:
                        abil.append(ab)
                    hits.append(f'{f - start}.{abil.index(ab)}')
            rows.append([a, exp, act, act - exp, ' '.join(hits)])
        seqs[seq] = rows
        print(key, seq, [(r[0], r[1]) for r in rows])
    survey['chars'][key] = {'w': weapon, 'd': abil, 's': seqs}
survey['source'] = re.sub(r'(; our build for .*)?$', '; our build for the patched characters (survey_patched.py)', survey['source'], count=1)
json.dump(survey, open(SURVEY, 'w'), separators=(',', ':'), ensure_ascii=False)
