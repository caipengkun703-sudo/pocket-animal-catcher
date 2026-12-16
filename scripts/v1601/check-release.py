"""Read only. python scripts/v1601/check-release.py <sealed RC1 ZIP> <RC2 delivery> [IDE copy]
Run after the RC2 replay, home tests and screenshot sweep. Redirect JSON to a report.
"""
from pathlib import Path
from zipfile import ZipFile
import hashlib
import json
import sys

if not __debug__:
    raise RuntimeError('Run without -O to enable all checks')
archive, root = map(Path, sys.argv[1:3])
reports = root / 'reports'
source = Path(__file__).resolve().parents[2]
project = root / 'wechat-release'
def read(path):
    return json.loads(path.read_bytes())
def sha(content):
    return hashlib.sha256(content).hexdigest()
def tree(folder):
    return {p.relative_to(folder).as_posix():sha(p.read_bytes()) for p in folder.rglob('*') if p.is_file()}
with archive.open('rb') as fp:
    sealed = hashlib.file_digest(fp, 'sha256').hexdigest()
assert sealed == 'a23b9eb9e6c132b870fdd2f6f3de1bdcb082b331a7aba47a73e692027c38b4b2'
report = read(reports / 'build-check.json')
new = tree(project)
assert len(new) == 480 and new == report['live']['hashes']
config = 'project.config.json'
program = 'game.js'
with ZipFile(archive) as z:
    before = json.loads(z.read('reports/build-check.json'))
    prev = before['live']['hashes']
    assert len(prev) == 490
    for p, h in prev.items():
        assert sha(z.read('wechat-release/' + p)) == h, p
    removed = sorted(prev.keys()-new.keys())
    assert len(removed) == 10 and removed == sorted(report['retired'])
    assert not new.keys()-prev.keys()
    assert sorted(k for k in new if prev[k]!=new[k]) == [program,config]
    oldConfig = json.loads(z.read('wechat-release/'+config))
    newConfig = read(project/config)
    assert newConfig == dict(oldConfig, projectname='animal-catcher-120-rc2')
    for k in ('catalog','categories','labels','registeredGallery','steps','frames','pixels','balls',
              'activations','doublePicks','parallelTurns','wins','remaining','peak'):
        assert before[k] == report[k], k
    assert json.loads(z.read('reports/replay.json')) == read(reports/'replay.json')
    # Verify all unchanged modules against source in RC1, including unmodified art masters.
    sourcePaths = ('packages/', 'campaign/', 'wechat-minigame/src/', 'wechat-minigame/art/',
                   'wechat-minigame/ranking-open-data/', 'wechat-minigame/templates/',
                   'wechat-minigame/ad-units.production.json', 'wechat-minigame/ranking-release.json')
    checked = 0
    changed = []
    for name in z.namelist():
        path = name.removeprefix('source/')
        if name == path or not path.startswith(sourcePaths):
            continue
        data = (source/path).read_bytes()
        if data != z.read(name):
            changed.append(path)
        else:
            checked += 1
    assert sorted(changed) == sorted(['wechat-minigame/art/rc2/home-bounds.json']+
        ['wechat-minigame/src/'+f+'.ts' for f in ['economy-panels','home-scene','main','rc2-theme','view-model','view','web-front']]), changed
    oldBounds = json.loads(z.read('source/wechat-minigame/art/rc2/home-bounds.json'))
    bounds = read(source/'wechat-minigame/art/rc2/home-bounds.json')
    assert oldBounds['islands']==bounds['islands'] and oldBounds['logo']==bounds['logo']
    assert oldBounds['animals'].keys()==bounds['animals'].keys()
    delta = {a for a in bounds['animals'] if bounds['animals'][a]!=oldBounds['animals'][a]}
    assert delta==set(read(source/'wechat-minigame/art/rc2/visuals.json')['brands'])
    bytesChanged = {k:[len(z.read('wechat-release/'+k)), (project/k).stat().st_size if k in new else 0]
                    for k in [program,config]+removed}
images = reports/'images'
cases = read(reports/'home-840.json')
photos = read(images/'rc2-captures.json')
baseline = read(images/'rc1-captures.json')
assert cases['gameSha256']==photos['binary']['sha256']==new[program]
assert baseline['binary']['sha256']==prev[program]
snapshots = baseline['screens'] + photos['screens'] + photos['boards']
for photo in snapshots:
    assert sha((images/photo['file']).read_bytes()) == photo['sha256']
assert cases['checks']==840 and sorted(s['width'] for s in cases['screens'])==[320,360,390,430]
catalog = {row['id']:row for row in cases['images']}
actual = photos['sweep']
assert len(actual)==len(catalog)==len({row['sha256'] for row in actual})==210
for row in actual:
    expected = catalog[row['id']]
    assert not row['clipped'] and row['width']==row['height']==512
    assert abs(row['scaleX']-row['scaleY'])<1e-6 and row['shear']==[0,0]
    for k in ('name','sha256','animalId'):
        assert row[k]==expected[k]
    assert row['opaque']==expected['visiblePixels'],row['id']
    assert row['file']==expected['path'] and new[row['file']]==row['sha256']
    if row['animalId'] in delta:
        assert bounds['animals'][row['animalId']]==row['opaque']+[512,512]
assert catalog['R002']['path']=='assets/R002-hd.webp.bin'
for case in cases['screens']:
    assert {row['id'] for row in case['rows']}==catalog.keys()
    assert case['arrowsAndSwipesPassed'] and case['islands']==7 and case['maxCentreError']<1
    assert case['minArrowGap']>0 and case['minLogoGap']>8
    for row in case['rows']:
        assert row['footBelowIslandTop']>8 and row['aboveNameCentre']>10
assert not photos['errors']
if len(sys.argv)>3:
    current=tree(Path(sys.argv[3]))
    assert current==new
print(json.dumps(dict(rc1ArchiveSHA256=sealed, frozenReplayMatches=True,
    identicalRuntimeFiles=len(new)-2, unchangedProtectedSourceFiles=checked,
    mainSHA256=new[program], openDataSHA256=new['ranking-open-data/index.js'],
    afterIDECompileMatches=True if len(sys.argv)>3 else None, configChange={'projectname':[oldConfig['projectname'],newConfig['projectname']]},
    changedSource=changed, changedRuntimeBytes=bytesChanged, rc1=before['live']['bytes'], rc2=report['live']['bytes'],
    savedBytes=before['live']['total']-report['live']['total'],
    verifiedScreenshots=len(snapshots), distinctHDImages=len(actual), testedLayouts=cases['checks'],
    fox=catalog['R002']),indent=2,ensure_ascii=False))
