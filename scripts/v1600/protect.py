"""Offline RC1 integrity check. Run in the Git checkout with the archive drive mounted.

python scripts/v1600/protect.py <WeChat project> <report.json> [--archive D:/AnimalCatcher]
Python 3.11+. No dependency on a WeChat session, local saves or an internet connection.
"""
import argparse
import hashlib
import json
import subprocess
from collections import Counter
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile


BASE = 'ae13746ab8cc3a794f51875460edc6ae31f60230'
STABLE = '62bc7a249acd309f53a739cc5adc490fd402ef33'
ROOT = Path(__file__).resolve().parents[2]
CONFIG = 'project.config.json'
PRIVATE = 'project.private.config.json'
FROZEN = {
    'animal-catcher-210-v1.2.0-final': '86c59a8a6cdeae1bcab25a16bb9303d4487d7af2815314944bd7d3bd25518b31',
    'animal-catcher-210-art-v1.2.0-final': '9bcd31fc19baa5f271ecedaa4c8ff654a3d76735a2f7300729d0e1aac9b1c663',
}


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(path, expected=None):
    with path.open('rb') as f:
        value = hashlib.file_digest(f, 'sha256').hexdigest()
    if expected:
        check(value == expected, f'SHA-256 mismatch {path}: {value} != {expected}')
    return value


def files(folder):
    return {p.relative_to(folder).as_posix(): sha(p) for p in folder.rglob('*') if p.is_file()}


def compare(label, actual, expected):
    diff = sorted(k for k in actual.keys() | expected.keys() if actual.get(k) != expected.get(k))
    check(not diff, f'{label}: {len(diff)} differences (first 10) {diff[:10]}')
    return len(actual)


def manifest(path):
    rows = path.read_text(encoding='utf-8-sig').splitlines()
    hashes = {row[66:]: row[:64] for row in rows}
    check(len(rows) == len(hashes) and all(row[64:66] == '  ' for row in rows), f'Invalid manifest {path}')
    return hashes


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args]).decode('utf-8').strip()


def git_guard():
    branches = {'refs/heads/release/v1.1.0': STABLE, 'refs/tags/v1.1.0^{}': STABLE,
                'refs/heads/feature/v1.2.0-stage5.4-wechat-trial': BASE}
    for ref, expected in branches.items():
        check(git('rev-parse', ref) == expected, f'Baseline moved: {ref}')
    git('merge-base', '--is-ancestor', BASE, 'HEAD')
    paths = set(git('diff', '--name-only', BASE).splitlines())
    paths.update(git('ls-files', '--others', '--exclude-standard').splitlines())
    allowed = {'.gitignore', 'package.json', 'package-lock.json', 'wechat-minigame/build.mjs',
               'scripts/v1540/verify.mjs', 'tests/wechat-stage54-ad.test.mjs'}
    changed = sorted(p for p in paths if p not in allowed and not p.startswith('scripts/v1600/'))
    check(not changed, f'Unexpected source changes relative to {BASE}: {changed[:10]}')
    return dict(baseline=BASE, baselineTree=git('rev-parse', BASE + '^{tree}'), refs=branches,
                checkout=git('rev-parse', 'HEAD'), changes=sorted(paths))


def verify(project, archive):
    # Pin historical archives and manifests, not the mutable IDE project metadata.
    g = git_guard()
    v110 = archive / 'v110-release'
    s54 = archive / 'v120-stage5.4-review'
    old_zip = archive / 'pocket-animal-catcher-v1.1.0-release.zip'
    trial_zip = archive / 'pocket-animal-catcher-v1.2.0-stage5.4-review.zip'
    zips = {}
    for path, expected in [(old_zip, '4141ddbdde2f51833696c0c1d4bff396b99eb7722354060ac0f18390d409efaf'),
                           (trial_zip, '33d1a65a245c0815fbcf6019a9543f8fa409630e2938e5014d3f73cf39089a4f')]:
        check(path.with_suffix('.zip.sha256').read_text(encoding='utf-8-sig').split()[0].lower() == expected,
              f'Changed checksum sidecar {path}')
        zips[path.name] = sha(path, expected)
    old_manifest = v110 / 'reports/release-sha256.json'
    v110_hash = sha(old_manifest, 'fa2bb11917981c7d713fb9a7ba638a70cee0f6e4c4b8eb249b781b56c3e9b6a3')
    stable_count = compare('v1.1.0', files(v110 / 'wechat-upload'), json.loads(old_manifest.read_bytes()))
    frozen, art = {}, {}
    for name, checksum in FROZEN.items():
        folder = archive / name
        index = folder / 'SHA256SUMS.txt'
        sha(index, checksum)
        expected = manifest(index)
        actual = files(folder)
        actual.pop(index.name)
        frozen[name] = dict(manifestSha256=checksum, identical=compare(name, actual, expected))
        if name == 'animal-catcher-210-art-v1.2.0-final':
            art = actual
    index = s54 / 'SHA256SUMS.txt'
    with ZipFile(trial_zip) as z:
        check(z.read(index.name) == index.read_bytes(), 'Stage5.4 checksum list differs from its sealed archive')
        original_config = json.loads(z.read('wechat-trial/' + CONFIG))
        trial_script = z.read('wechat-trial/game.js')
    hashes = manifest(index)
    live = {k.removeprefix('wechat-trial/'): v for k, v in hashes.items() if k.startswith('wechat-trial/')}
    check(len(live) == 490, 'Stage5.4 file count mismatch')
    local = files(s54)
    local.pop(index.name)
    local_private = local.pop('wechat-trial/' + PRIVATE, None)
    local_config = local.pop('wechat-trial/' + CONFIG)
    hashes.pop('wechat-trial/' + CONFIG)
    count = compare('Stage5.4 delivery (excluding trial IDE configuration)', local, hashes)
    source = json.loads((s54 / 'reports/source-identity.json').read_bytes())
    check(source['commit'] == BASE and source['blobCount'] == sum(k.startswith('source/') for k in local),
          'Unrecognized Stage5.4 source archive')
    rc = files(project)
    private = rc.pop(PRIVATE, None)
    profile = rc.pop(CONFIG)
    trial_profile = live.pop(CONFIG)
    # Only the strict boolean __RANK_RELEASE__ constant may change in the minified
    # main domain. This builds an in-memory comparison value, never patches game.js.
    literal = b'"wechat-trial"'
    check(trial_script.count(literal) == 1, 'Ambiguous Stage5.4 rank flag')
    expected_script = trial_script.replace(literal, b'!0', 1)
    check((project / 'game.js').read_bytes() == expected_script, 'Unexpected RC1 game.js bytes')
    original_main, main = live.pop('game.js'), rc.pop('game.js')
    check(main == hashlib.sha256(expected_script).hexdigest(), 'Inconsistent RC1 game.js fingerprint')
    change = dict(flag='__RANK_RELEASE__', byteOffset=trial_script.index(literal),
                  before=literal.decode(), after='!0', beforeBytes=len(trial_script), afterBytes=len(expected_script),
                  beforeSha256=original_main, afterSha256=main)
    runtime = compare('Stage5.4 trial to RC1, all other runtime files', rc, live)
    for p in [project, s54 / 'wechat-trial']:
        config = json.loads((p / CONFIG).read_bytes())
        for field in ['appid', 'compileType']:
            check(config[field] == original_config[field], f'{p}: {field} changed')
    art_index = archive / 'v120-stage5.3-r2-review/reports/content/art-audit.json'
    art_sha = sha(art_index, '016ae978e5647e04f3d60cc91a331eddd6b225ca094a49448b9b1dbcfc04aeb4')
    rows = json.loads(art_index.read_bytes())['rows']
    roles = Counter(a['role'] for a in rows)
    check(roles == {'collection': 210, 'silhouette': 210, 'island': 7}, f'Invalid art totals {roles}')
    check(len({a['physical'] for a in rows}) == len({a['source'] for a in rows}) == 427, 'Duplicate art path')
    for a in rows:
        check(a['sourceSha256'] == art[a['source']] and a['sha256'] == rc[a['physical']],
              f"Artwork differs from frozen master or accepted runtime: {a['physical']}")
    return dict(verifiedAt=datetime.now().astimezone().isoformat(), git=g, archives=zips, frozen=frozen,
                v110=dict(identical=stable_count, manifestSha256=v110_hash),
                stage54=dict(identicalExcludingTrialIDEConfig=count, manifestSha256=sha(index),
                             sourceFiles=source['blobCount'], sealedConfig=trial_profile,
                             localConfig=local_config, localConfigDiffers=local_config != trial_profile,
                             ignoredPrivateConfig=local_private),
                rc1=dict(identicalRuntime=runtime, config=profile, ignoredPrivateConfig=private,
                         main=main, mainOnlyDifference=change, openData=rc['ranking-open-data/index.js'],
                         artIndexSha256=art_sha, pairedArtFiles=roles))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('report', type=Path)
    parser.add_argument('--archive', type=Path, default=Path('D:/AnimalCatcher'))
    args = parser.parse_args()
    result = verify(args.project, args.archive)
    args.report.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print('OK', result['rc1']['identicalRuntime'], 'runtime files;', result['rc1']['pairedArtFiles'])
