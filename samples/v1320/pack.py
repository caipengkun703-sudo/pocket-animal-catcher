"""Build or re-read the immutable Stage3.2 delivery. Validation is also run from the extracted ZIP."""
import csv
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
if not __debug__:
    raise RuntimeError('Assertions required')
source=Path(__file__).resolve().parent
audit=json.loads((source/'audit.json').read_bytes())
parent=Path(os.environ.get('ANIMAL_CATCHER_OUTPUT','D:/AnimalCatcher')).resolve()
root=parent/audit['baseline']
dest=parent/'pocket-animal-catcher-v1.2.0-stage3.2-final.zip'
sidecar=dest.with_suffix('.zip.sha256')
sha=lambda data:hashlib.sha256(data).hexdigest()
sums=(root/'SHA256SUMS.txt').read_bytes()
assert sha(sums)==audit['sha256sums']
listing={s[66:]:s[:64] for s in sums.decode('utf8').splitlines()}
assert len(listing)==audit['listed']
listing['SHA256SUMS.txt']=audit['sha256sums']
assert sorted(listing)==sorted(f.relative_to(root).as_posix() for f in root.rglob('*') if f.is_file())
def get(name):
    f=root/name
    assert f.resolve().is_relative_to(root)
    data=f.read_bytes()
    assert sha(data)==listing[name],name
    return data
idx=json.loads(get('reports/final-175.json'))
with (root/'reports/final-175.csv').open(encoding='utf-8-sig',newline='') as fp:
    head,*rows=csv.reader(fp)
assert len(rows)==len(idx['levels'])==175
for n,(r,cols) in enumerate(zip(idx['levels'],rows),1):
    assert list(map(str,[n,r['internalOrder'],r['id'],r['name'],r['category'],r['animalId'],r['levelId'],r['V1'],r['V2'],r['label'],r['steps'],r['data']['file'],r['proof']['file'],r['art']['pixel']['file'],r['art']['matrix']['file'],r['fingerprint']]))==cols
if not dest.exists():
    assert not sidecar.exists()
    with ZipFile(dest,'x') as z:
        for name in sorted(listing):
            zi=ZipInfo(name,(2026,12,15,0,0,0))
            zi.create_system=3
            zi.external_attr=0o100644<<16
            z.writestr(zi,get(name),compress_type=ZIP_DEFLATED,compresslevel=6)
with tempfile.TemporaryDirectory(dir=source) as temporary:
    target=Path(temporary)
    with ZipFile(dest) as z:
        assert sorted(z.namelist())==sorted(listing)
        for name,expected in listing.items():
            data=z.read(name)
            assert data==get(name)
            assert sha(data)==expected
            f=target/name
            assert f.resolve().is_relative_to(target)
            f.parent.mkdir(parents=True,exist_ok=True)
            f.write_bytes(data)
    result=subprocess.check_output(['node','verify-175.mjs'],cwd=target).decode('utf8').replace('\r\n','\n').strip()
    assert result==audit['log'],result
checksum=sha(dest.read_bytes())
line=checksum+'  '+dest.name+'\n'
if not sidecar.exists():
    with sidecar.open('xb') as f:
        f.write(line.encode('utf8'))
assert sidecar.read_bytes()==line.encode('utf8')
print(result)
print(len(listing),'files',dest.stat().st_size,'bytes',line)
