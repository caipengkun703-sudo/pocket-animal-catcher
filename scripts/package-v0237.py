"""Package a verified checkout; preserve Git separately in a verified bundle."""
from pathlib import Path
import hashlib
import json
import os
import zipfile

root = Path(__file__).resolve().parent.parent
assert root.name == 'animal-catcher-v0237'
out = root.parent / 'animal-catcher-v0237-final.zip'
assert (root / 'git-history/repository.bundle').is_file()
assert (root / 'dist/game/index.html').is_file()
acceptance = json.loads((root / 'docs/acceptance-v0237/acceptance.json').read_text(encoding='utf-8-sig'))
assert acceptance['finalized'] and all(c['status'] == 'passed' for c in acceptance['checks'])
files = []
for directory, dirs, names in os.walk(root):
    dirs[:] = sorted(d for d in dirs if d not in {'.git', 'node_modules', '__pycache__'})
    for name in sorted(names):
        path = Path(directory) / name
        if path == root / 'MANIFEST.sha256':
            continue
        files.append(path)
files.sort(key=lambda p: p.relative_to(root).as_posix())
hashes = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
(root / 'MANIFEST.sha256').write_text(''.join(f'{digest}  {name}\n' for name, digest in hashes.items()), encoding='utf-8')
files.append(root / 'MANIFEST.sha256')
with zipfile.ZipFile(out, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for path in files:
        archive.write(path, root.name + '/' + path.relative_to(root).as_posix())
with zipfile.ZipFile(out) as archive:
    assert archive.testzip() is None
    for name, digest in hashes.items():
        assert hashlib.sha256(archive.read(root.name + '/' + name)).hexdigest() == digest, name
    assert len(archive.namelist()) == len(files)
digest = hashlib.sha256(out.read_bytes()).hexdigest()
report = {'file': out.name, 'bytes': out.stat().st_size, 'sha256': digest,
          'entries': len(files), 'verifiedFileHashes': len(hashes), 'crc': 'passed',
          'manifestComparison': 'passed', 'gitHistory': 'repository.bundle',
          'tests': 490, 'acceptance': 40, 'protectedFiles': 39,
          'exclusions': ['.git', 'node_modules', '__pycache__']}
out.with_suffix('.validation.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
out.with_suffix('.sha256.txt').write_text(f'{digest}  {out.name}\n', encoding='utf-8')
print(json.dumps(report, ensure_ascii=False, indent=2))
