"""Check V0.24.1 protected content and all its test files against the actual release ZIP."""
from pathlib import Path
from zipfile import ZipFile
import hashlib
import json
import sys

root = Path(__file__).resolve().parents[2]
archive = Path(sys.argv[1])
with archive.open('rb') as stream:
    seal = hashlib.file_digest(stream, 'sha256').hexdigest()
if seal != '1f69e90e97841bb89f64db7064bd03a4fda2f4777eca06d953a54f698f984fef':
    raise ValueError('Expected the original V0.24.1 final ZIP')

groups = ('campaign', 'assets/animal-library', 'levels', 'examples', 'public/expert100-v2', 'packages/core',
          'packages/level-format', 'packages/runtime-rescue', 'backend/src', 'database/migrations', 'tests', 'backend/tests')
rows = []
with ZipFile(archive) as source:
    for group in groups:
        names = [n for n in source.namelist() if n.startswith(group + '/') and not n.endswith('/')]
        if not names:
            raise ValueError(group)
        for name in names:
            if (root / name).read_bytes() != source.read(name):
                raise ValueError('Baseline differs: ' + name)
        rows.append({'directory': group, 'originalFiles': len(names), 'changedFiles': 0})
print(json.dumps({'baselineCommit': 'f9e3988d6ca77f6eca5aac4774aef8f2ce3b49f3', 'baselineZipSHA256': seal,
                  'unchangedOriginals': rows, 'passed': True}, indent=2))
