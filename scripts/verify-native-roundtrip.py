"""Compare real, browser-created draft boards with library PNGs through independent Pillow decoding."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/acceptance-v0237.2'
records = json.loads((OUT / 'browser-cases.json').read_text('utf-8'))['cases']
assert len({(row['animalId'], row['spec']) for row in records}) == 24
assert len({row['animalId'] for row in records}) == 8
results = []
for case in records:
    directory = OUT / 'pixels' / case['prefix']
    original = directory / 'original.png'
    assert original.read_bytes() == (ROOT / 'assets/animal-library' / case['libraryPath']).read_bytes()
    source = Image.open(original).convert('RGBA')
    draft = json.loads((directory / 'draft-board.json').read_text('utf-8'))
    board, palette = draft['board'], draft['palette']
    assert len(palette) == 6 and len(board['cells']) == board['width'] * board['height']
    assert all(isinstance(k, int) and -1 <= k < 6 for k in board['cells'])
    colors = [tuple(bytes.fromhex(c[1:])) + (255,) for c in palette]
    image = Image.new('RGBA', (board['width'], board['height']))
    image.putdata([(0, 0, 0, 0) if k == -1 else colors[k] for k in board['cells']])
    restored = directory / 'restored.png'
    image.save(restored)
    actual = Image.open(restored).convert('RGBA')
    assert actual.size == source.size
    src, dst = [list(im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata()) for im in (source, actual)]
    diff = sum(p != q and (p[3] != 0 or q[3] != 0) for p, q in zip(src, dst))
    mask_diff = sum((p[3] == 0) != (q[3] == 0) for p, q in zip(src, dst))
    histogram = lambda pixels: Counter('#' + bytes(c[:3]).hex() for c in pixels if c[3])
    a, b = histogram(src), histogram(dst)
    assert diff == mask_diff == 0 and a == b and len(a) == 6
    results.append(dict(animal=case['name'], variant=case['spec'], width=image.width, height=image.height,
                        visible=sum(a.values()), transparent=len(src)-sum(a.values()), originalCounts=dict(a),
                        restoredCounts=dict(b), differentPixels=diff, maskDifferences=mask_diff,
                        visiblePositionsMatch=1, visibleColorsMatch=1, transparentMaskMatch=1,
                        originalSha256=sha256(original.read_bytes()).hexdigest(),
                        restoredSha256=sha256(restored.read_bytes()).hexdigest()))
report = dict(comparator='Pillow RGBA vs browser draft board, written and re-decoded PNG', cases=len(results),
              cells=sum(r['width']*r['height'] for r in results), visible=sum(r['visible'] for r in results),
              differences=sum(r['differentPixels'] for r in results), results=results)
(OUT / 'pixel-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print({k:v for k,v in report.items() if k!='results'})
# Independent coordinate-sensitive RGBA oracle for the complete 100-animal library.
library = ROOT / 'assets/animal-library'
references = {}
for animal in json.loads((library / 'manifest.json').read_text('utf-8'))['animals']:
    for variant in ('small', 'medium', 'large'):
        filename = animal['files'][variant]
        samples = bytearray(Image.open(library / filename).convert('RGBA').tobytes())
        for pos in range(0, len(samples), 4):
            if samples[pos + 3] == 0:
                samples[pos:pos+3] = bytes(3)
        references[filename] = sha256(samples).hexdigest()
assert len(references) == 300
(OUT / 'library-rgba-sha256.json').write_text(json.dumps(references,indent=2)+'\n',encoding='utf-8')
