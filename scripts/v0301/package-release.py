"""Archive the exact committed source, verified native build and portable Git history."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCS = Path('docs/v0301')


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


def read(rel):
    return json.loads((ROOT / rel).read_bytes())


def digest(path):
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    output = parser.parse_args().output.resolve()
    if output.exists():
        raise SystemExit('The delivery file already exists: ' + str(output))
    if git('status', '--porcelain', '--untracked-files=no').strip():
        raise SystemExit('Commit source and QA records before packaging.')
    commit = git('rev-parse', 'HEAD').decode().strip()
    dist = ROOT / 'wechat-minigame/dist'
    script_hash = digest(dist / 'game.js')
    tests = read(DOCS / 'qa/compiled-ad-check.json')
    assert tests['passed'] and tests['binary']['sha256'] == script_hash
    assert set(tests['results']) == {'revive', 'energy', 'undo', 'extra', 'grab', 'net', 'practice'}
    inspection = read(DOCS / 'qa/verified-build.json')
    assert inspection['gameJsSha256'] == script_hash
    assert len(inspection['levels']) == 125 and inspection['rewardedVideo']['placementCount'] == 3
    receipt = read(DOCS / 'wechat-preview-info.json')
    assert 0 < receipt['size']['total'] <= 30 * 1024**2
    branch = git('symbolic-ref', 'HEAD').decode().strip()
    files = sorted(p for p in dist.rglob('*') if p.is_file() and p.name != 'project.private.config.json')
    assert len(files) == inspection['files']
    with tempfile.TemporaryDirectory(dir=output.parent, prefix='v0301-delivery-') as tmp:
        archive = Path(tmp) / output.name
        bundle = Path(tmp) / 'source-history.bundle'
        git('bundle', 'create', str(bundle), branch, 'HEAD')
        git('bundle', 'verify', str(bundle))
        git('archive', '--format=zip', '-3', '--output='+str(archive), 'HEAD')
        with zipfile.ZipFile(archive, 'a', compression=zipfile.ZIP_DEFLATED, compresslevel=4) as z:
            z.write(bundle, (DOCS / bundle.name).as_posix(), compress_type=zipfile.ZIP_STORED)
            for p in files:
                z.write(p, p.relative_to(ROOT).as_posix())
            z.writestr((DOCS/'git-history.txt').as_posix(), git('log','--date=iso-strict','--pretty=format:%h %ad %s'))
            z.writestr((DOCS/'changed-files.txt').as_posix(), git('diff','--name-status','31ea239','HEAD'))
            index = {'commit':commit, 'baseline':'31ea239',
                     'files':{p.relative_to(dist).as_posix():digest(p) for p in files}}
            z.writestr((DOCS/'build-checksums.json').as_posix(), json.dumps(index,indent=2))
        with zipfile.ZipFile(archive) as z:
            assert z.testzip() is None
            names = z.namelist()
            assert len(names) == len(set(names))
            assert not any(n.endswith(('/appid.local.txt','/ad-units.local.json')) for n in names)
            assert hashlib.sha256(z.read('wechat-minigame/dist/game.js')).hexdigest() == script_hash
        archive.rename(output)
    print(output, output.stat().st_size, digest(output))


if __name__ == '__main__':
    main()
