"""Package the committed 125-level release, portable Git history and verified WeChat build."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCS = 'docs/v0300-stage2'
DEFAULT = 'pocket-animal-catcher-v0300-final.zip'


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def data(rel):
    return json.loads((ROOT / rel).read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', nargs='?', type=Path, default=ROOT.parent / DEFAULT)
    output = parser.parse_args().output.resolve()
    if output.exists():
        raise SystemExit('Delivery already exists: ' + str(output))
    if git('status', '--porcelain', '--untracked-files=no').strip():
        raise SystemExit('Commit the tested source and reports before packaging.')

    stages = data(f'{DOCS}/release/125-levels.json')
    animals = data(f'{DOCS}/release/125-animals.json')['animals']
    assert len(stages) == len(animals) == len({entry['levelId'] for entry in stages}) == 125
    assert sorted(a['formalOrder'] for a in animals) == list(range(1, 126))
    dist = ROOT / 'wechat-minigame/dist'
    binary = sha(dist / 'game.js')
    for number in (101, 108, 125):
        touch = data(f'{DOCS}/touch/{number}/report.json')
        assert touch['passed'] and touch['binary']['sha256'] == binary
        assert touch['fingerprint'] == stages[number - 1]['proof']['fingerprint']
    games = sum(data(f'{DOCS}/difficulty/batches/batch-{n}.json')['completedGames'] for n in range(1, 5))
    assert games == 160000
    config = data('wechat-minigame/dist/project.config.json')
    assert config['compileType'] == 'game' and config['appid'].startswith('wx')
    for receipt in ('wechat-preview-info.json', 'zoo-review-info.json'):
        assert 0 < data(f'{DOCS}/release/{receipt}')['size']['total'] <= 30 * 1024**2
    assert data(f'{DOCS}/audit/final-levels.json')['proofsPassed'] == 125
    branch = git('symbolic-ref', 'HEAD').decode().strip()
    commit = git('rev-parse', 'HEAD').decode().strip()
    files = sorted(p for p in dist.rglob('*') if p.is_file() and p.name != 'project.private.config.json')

    with tempfile.TemporaryDirectory(dir=output.parent, prefix='zoo-stage2-pack-') as tmpdir:
        archive = Path(tmpdir) / output.name
        bundle = Path(tmpdir) / 'source-history.bundle'
        git('bundle', 'create', str(bundle), branch, 'HEAD')
        git('bundle', 'verify', str(bundle))
        git('archive', '--format=zip', '-3', '--output=' + str(archive), 'HEAD')
        with zipfile.ZipFile(archive, 'a', compression=zipfile.ZIP_DEFLATED, compresslevel=4) as z:
            for file in files:
                z.write(file, file.relative_to(ROOT).as_posix())
            z.write(bundle, f'{DOCS}/source-history.bundle', compress_type=zipfile.ZIP_STORED)
            z.writestr(f'{DOCS}/git-history.txt', git('log', '--date=iso-strict', '--pretty=format:%h %ad %s'))
            z.writestr(f'{DOCS}/changed-files.txt', git('diff', '--name-status', '447f2d8', 'HEAD'))
            checksums = {file.relative_to(dist).as_posix(): sha(file) for file in files}
            z.writestr(f'{DOCS}/build-checksums.json', json.dumps({'git': commit, 'files': checksums}, indent=1) + '\n')
        with zipfile.ZipFile(archive) as z:
            bad = z.testzip()
            if bad:
                raise ValueError('Archive CRC failed for ' + bad)
            names = z.namelist()
            assert len(names) == len(set(names))
            assert len([n for n in names if n.startswith('campaign/v0300/stage2/levels/') and n.endswith('.json')]) == 20
            assert hashlib.sha256(z.read('wechat-minigame/dist/game.js')).hexdigest() == binary
        archive.rename(output)
    print(str(output), output.stat().st_size, sha(output))


if __name__ == '__main__':
    main()
