"""Check the RC runtime against the accepted campaign, including the independent review build."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def json_hash(data):
    raw = json.dumps(data, sort_keys=True, separators=(',', ':')).encode()
    return hashlib.sha256(raw).hexdigest()


def inventory(root):
    return {p.relative_to(root).as_posix(): sha(p) for p in sorted(root.rglob('*'))
            if p.is_file() and p.name != 'project.private.config.json'}


def check_build(root, stable, review):
    files = inventory(root)
    game = read(root / 'game.json')
    project = read(root / 'project.config.json')
    assert project['compileType'] == 'game' and project['appid'] == stable['appid']
    assert project['setting']['urlCheck'] and not game.get('debug')
    assert len(game['subpackages']) == 10
    cloud_dir = game.get('openDataContext')
    assert bool(cloud_dir) == review
    app = (root / 'game.js').read_text(encoding='utf8')
    for term in ('getOpenDataContext', 'shareAppMessage', 'scope.WxFriendInteraction'):
        assert (term in app) == review, (root, term)
    for term in ('getFriendCloudStorage', 'getUserCloudStorage', 'setUserCloudStorage'):
        assert term not in app, ('primary-domain cloud access', term)
    if review:
        for f in ['index.js', 'geometry.js']:
            assert (root / cloud_dir / f).is_file()
        service = (root / cloud_dir / 'index.js').read_text(encoding='utf8')
        for term in ('getFriendCloudStorage', 'getUserCloudStorage', 'setUserCloudStorage',
                     'getSharedCanvas', 'animal_collection_count_v1'):
            assert term in service, term
        for term in ('postMessage(', 'wx.request(', 'uploadFile(', 'setStorageSync('):
            assert term not in service, term
        assert (root / 'assets/social/share-card.jpg').is_file()
    else:
        assert not any('ranking-open-data/' in f or 'assets/social/' in f for f in files)
    groups = {p['root'].strip('/'): 0 for p in game['subpackages']}
    groups['main'] = 0
    for f in files:
        part = f.split('/')[0]
        groups[part if part in groups else 'main'] += (root / f).stat().st_size
    assert all(size < 4 * 1024 ** 2 for size in groups.values())
    assert sum(groups.values()) < 30 * 1024 ** 2
    assert all(unit in app for unit in stable['awards'].values())
    return files, dict(appid=project['appid'], entrySha256=files['game.js'], openDataContext=cloud_dir,
                       files=len(files), bytesByPackage=groups, totalBytes=sum(groups.values()))


def main():
    ap = argparse.ArgumentParser()
    for name in ('baseline', 'runtime_hashes', 'proofs', 'output'):
        ap.add_argument(name, type=Path)
    ap.add_argument('--release', action='store_true')
    args = ap.parse_args()
    baseline, hashes, proof = map(read, (args.baseline, args.runtime_hashes, args.proofs))
    runtime = Path('wechat-minigame')
    campaign = read(runtime / 'generated/runtime-campaign.json')
    assert proof['count'] == proof['proofsPassed'] == proof['capacityPass'] == len(campaign) == 125
    for row, accepted, level in zip(proof['rows'], baseline['levels'], campaign, strict=True):
        assert row['levelId'] == accepted['levelId'] == level['levelId']
        assert row['animalId'] == accepted['animalId'] == level['animalId']
        assert row['proofPassed'] and row['slots'] == 5 and not row['tools'] and not row['rescues']
        assert row['fingerprint'] == accepted['fingerprint'] and row['proofSha256'] == accepted['proofSha256']
        assert row['pixels'] == row['capacity'] and json_hash(level) == accepted['officialSHA256']
    assert len({l['animalId'] for l in campaign}) == 125
    for f, digest in baseline['engineFiles'].items():
        assert sha(Path(f)) == digest, f
    for f, digest in baseline['protected'].items():
        assert sha(Path(f)) == digest, f
    assert read(runtime / 'ad-units.production.json') == baseline['awards']
    data = {}
    builds = [('release', 'dist')] if args.release else [('default', 'dist'), ('review', 'dist-friend-ranking-review')]
    for mode, name in builds:
        files, record = check_build(runtime / name, baseline, review=(mode in ('review', 'release')))
        for f, digest in hashes.items():
            if f not in ('game.json', 'game.js', 'project.config.json'):
                assert files.get(f) == digest, (mode, f)
        record['deltaVsStableBytes'] = record['totalBytes'] - baseline['totalBytes']
        record['deltaMainBytes'] = record['bytesByPackage']['main'] - baseline['mainBytes']
        record['addedFiles'] = sorted(files.keys() - hashes.keys())
        record['changedFiles'] = sorted(f for f in hashes if files[f] != hashes[f])
        data[mode] = record
        (args.output / (mode + '-sha256.json')).write_text(json.dumps(files, indent=2), 'utf8')
    data.update(levels=125, steps=sum(r['pathLength'] for r in proof['rows']),
                protectedEngineFiles=len(baseline['engineFiles']),
                engineManifestSHA256=json_hash(baseline['engineFiles']),
                acceptedCommit=subprocess.check_output(['git', 'rev-parse', 'v1.0.1^{}'],text=True).strip(),
                saveCompatibilityProfiles=len(read(args.output / 'runtime/upgrade-profiles.json')['fixtures']))
    (args.output / 'rc-audit.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), 'utf8')
    print(json.dumps(data, ensure_ascii=False))


if __name__ == '__main__':
    main()
