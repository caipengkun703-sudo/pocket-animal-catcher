"""Read-only Stage3.1 PNG/matrix and candidate CSV verification. Outputs one JSON object."""
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import sys
from PIL import Image

if not __debug__:
    raise RuntimeError("Assertions required")
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[3]/'art-tools'))
from color_science import palette_metrics

root = Path(sys.argv[1]).resolve()
sha = lambda b: hashlib.sha256(b).hexdigest()
raw = lambda p: (root/p).read_bytes()
read = lambda p: json.loads(raw(p))
entries = read('reports/candidate-175.json')['levels']
with (root/'reports/candidate-175.csv').open(encoding='utf-8-sig', newline='') as f:
    head, *tab = csv.reader(f)
assert len(tab) == len(entries) == 175
assert len(head) == 16
reports = []
hd_count = 0


def decode(data):
    with Image.open(io.BytesIO(data)) as im:
        assert im.format == 'PNG'
        im.verify()
    with Image.open(io.BytesIO(data)) as im:
        assert im.mode == 'RGBA'
        return im.copy()


def connected(rows):
    cells = {(x, y) for y, line in enumerate(rows) for x, ch in enumerate(line) if ch != '.'}
    scan = [cells.pop()]
    while scan:
        x,y = scan.pop()
        for q in [(x-1,y),(x,y+1),(x+1,y),(x,y-1)]:
            if q in cells:
                cells.remove(q)
                scan.append(q)
    return not cells


for n, (r, cols) in enumerate(zip(entries, tab), 1):
    identifier = r['id']
    art = r['art']
    assert n == r['displayOrder']
    assert cols == list(map(str, [n, r['internalOrder'], identifier, r['name'], r['category'], r['animalId'], r['levelId'],
                                  r['V1'], r['V2'], r['label'], r['steps'], r['data']['file'], r['proof']['file'],
                                  art['pixel']['file'], art['matrix']['file'], r['fingerprint']])), identifier
    for entry in art.values():
        assert sha(raw(entry['file'])) == entry['sha256']
    level = read(r['data']['file'])
    grid = read(art['matrix']['file'])
    assert grid['name'] == r['name'] and grid['id'] == r.get('artSourceKey', identifier)
    rows = grid['rows']
    palette = grid['palette']
    assert palette == level['palette'] and len(set(palette)) == len(palette) == 6
    assert len(rows) == r['height'] and all(len(row) == r['width'] and re.fullmatch(r'[.0-5]+', row) for row in rows)
    seq = ''.join(rows)
    assert [seq.count(str(i)) for i in range(6)] == r['colors'] and sum(r['colors']) == r['pixels'] and min(r['colors']) > 0
    assert [(-1 if ch == '.' else int(ch)) for ch in seq] == level['board']['cells']
    rows_sha = sha(json.dumps(rows, separators=(',',':')).encode('utf8'))
    if n <= 125:
        assert rows_sha == r['matrixRowsSha256']
    else:
        assert 400 <= r['pixels'] <= 1000
    image = decode(raw(art['pixel']['file']))
    assert image.size == (r['width'], r['height']) == (level['board']['width'], level['board']['height'])
    colors = [bytes.fromhex(v[1:] + 'ff') for v in palette]
    assert image.tobytes() == b''.join(bytes(4) if ch == '.' else colors[int(ch)] for ch in seq)
    assert connected(rows), identifier
    metrics = palette_metrics(palette)
    assert metrics['minDeltaE00'] >= 20, identifier
    row = dict(id=identifier, order=n, name=r['name'], animalId=r['animalId'], levelId=r['levelId'],
               width=image.width, height=image.height, valid=r['pixels'], colors=r['colors'],
               pixel=art['pixel'], matrix=art['matrix'], rgbaSha256=sha(bytes(image.size)+image.tobytes()),
               matrixRowsSha256=rows_sha, minDeltaE00=round(metrics['minDeltaE00'], 6),
               fourConnected=True, mismatchedPixels=0)
    if n > 125:
        path = f"stage3-50/art/{identifier}-large.png"
        large = decode(raw(path))
        assert large.size == (image.width*12, image.height*12)
        assert image.resize(large.size, Image.Resampling.NEAREST).tobytes() == large.tobytes()
        row['preview'] = dict(file=path, sha256=sha(raw(path)))
    if n <= 125 or r['sample']:
        a, b = [decode(raw(art[k]['file'])) for k in ('hd','shadow')]
        assert a.size == b.size == (512,512)
        low, high = a.getchannel('A').getextrema()
        assert low == 0 and high in (253, 254, 255)
        row['hdAlphaMax'] = high
        assert a.getchannel('A').tobytes() == b.getchannel('A').tobytes()
        hd_count += 1
        row.update(hd=art['hd'],shadow=art['shadow'],alphaMismatch=0)
    else:
        assert set(art) == {'pixel', 'matrix'}
    reports.append(row)

for key in ['id','levelId','animalId','name','rgbaSha256','matrixRowsSha256']:
    assert len({r[key] for r in reports}) == 175
assert hd_count == 130
assert [sum(r.get('hdAlphaMax') == v for r in reports) for v in [253, 254, 255]] == [6, 92, 32]
assert len({r['pixel']['sha256'] for r in reports}) == 175
summary = dict(entries=175, pngMatches=175, matrixMatches=175, csvMatches=175, fourConnected=175, distinctRawImages=175,
               totalPixels=sum(r['valid'] for r in reports), smallestDeltaE00=min(r['minDeltaE00'] for r in reports),
               hdMatched=hd_count, silhouettesMatched=hd_count, previewsMatched=50, nativeOnly=45)
print(json.dumps(dict(summary=summary, records=reports), ensure_ascii=True))
