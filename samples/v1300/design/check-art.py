"""Check pixels without touching source art. Rebuild only the two adjacent audit reports.

python -B samples/v1300/design/check-art.py [remaster-125-v2-final directory] [--check-only]
Uses the same palette_metrics and pixel / connectivity / silhouette checks as samples/v120/audit/art.py.
"""
import argparse
from collections import Counter
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import unicodedata

from PIL import Image

if not __debug__:
    raise RuntimeError("Do not pass -O. Verification requires assertions.")
sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
SAMPLES = HERE.parents[1]
sys.path.insert(0, str(SAMPLES.parent / 'art-tools'))
from color_science import palette_metrics

SAMPLE_TRAITS = {
    'S01': '三角与头盾、低身四足',
    'S02': '红色鞘翅、七枚黑点和短触角',
    'S03': '阶梯形背部骨板和尾刺',
    'S04': '粉白花瓣状足叶、三角头和折叠镰足',
    'S05': '大头、短前肢、粗尾和健壮后腿',
}
SAMPLE_BOUNDS = {'S01': (400, 500), 'S02': (500, 600), 'S03': (600, 750), 'S04': (750, 850), 'S05': (850, 1000)}
BASE_HASH = 'f3863c6d958109ddd3be26ad8b649a4cd0ec26d77bc7c71511069f340f19fd80'
THEMES = {'prehistoric': '史前动物', 'insect': '昆虫'}
DISPLAY_NOTE = '第 139 关「厚头龙」、第 143 关「肿头龙」保留策划指定的两个展示名。二者采用不同姿态、配色、矩阵和 ID。此处仅核对名称、身份和图像，不据此判定二者是不同生物物种。'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_sha(path):
    return sha(path.read_bytes())


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def array_sha(rows):
    return sha(json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))


def decode(png, grid):
    palette = grid['palette']
    rows = grid['rows']
    assert len(set(palette)) == len(palette) == 6
    assert all(re.fullmatch(r'#[0-9a-fA-F]{6}', color) for color in palette)
    assert 1 <= len(rows) <= 64 and 1 <= len(rows[0]) <= 64
    assert all(len(line) == len(rows[0]) and re.fullmatch(r'[.0-5]+', line) for line in rows)
    seq = ''.join(rows)
    assert all(str(index) in seq for index in range(6))
    colors = [bytes.fromhex(v[1:]+'ff') for v in palette]
    expected = b''.join(bytes(4) if n == '.' else colors[int(n)] for n in seq)
    with Image.open(io.BytesIO(png)) as check:
        assert check.format == 'PNG' and check.mode == 'RGBA'
        check.verify()
    with Image.open(io.BytesIO(png)) as image:
        assert image.size == (len(rows[0]), len(rows))
        assert image.tobytes() == expected
        rgba = image.copy()
    return rgba, seq


def identity(row, png, matrix, image):
    return dict(id=row['id'], name=unicodedata.normalize('NFKC', row['name']).casefold().strip(),
                levelId=row['levelId'], animalId=row['animalId'], pixelSha256=sha(png),
                matrixRowsSha256=array_sha(matrix['rows']),
                rgbaSha256=sha(bytes(image.size) + image.tobytes()))


def baseline_rows(root):
    path = root/'manifest.json'
    assert file_sha(path) == BASE_HASH, 'Unexpected remaster baseline'
    manifest = load(path)
    assert manifest['version'] == 'remaster-125-v2-final' and manifest['status'] == 'frozen'
    assert len(manifest['levels']) == 125
    for n, row in enumerate(manifest['levels'], 1):
        assert n == row['displayOrder']
        pixel, matrix = [row['art'][k] for k in ['pixel', 'matrix']]
        png = (root/pixel['file']).read_bytes()
        gridfile = root/matrix['file']
        assert file_sha(gridfile) == matrix['sha256']
        grid = load(gridfile)
        assert (grid['name'], grid['palette']) == (row['name'], row['palette'])
        assert grid['id'] == row['artSourceKey']
        image, _ = decode(png, grid)
        record = identity(row, png, grid, image)
        assert record['pixelSha256'] == pixel['sha256']
        assert record['matrixRowsSha256'] == row['matrixRowsSha256']
        yield record


def connected(rows):
    occupied = {(x, y) for y, line in enumerate(rows) for x, c in enumerate(line) if c != '.'}
    queue = [occupied.pop()]
    while queue:
        x, y = queue.pop()
        for pos in ((x-1, y), (x+1, y), (x, y-1), (x, y+1)):
            if pos in occupied:
                occupied.remove(pos)
                queue.append(pos)
    return not occupied


def sample_assets(art, key, old):
    assets = {}
    for asset, expected in old['files'].items():
        path = art/asset
        assert file_sha(path) == expected, path
        assets[asset] = expected
    with Image.open(art/f'{key}-hd.png') as hd, Image.open(art/f'{key}-shadow.png') as shadow:
        assert hd.size == shadow.size == (512, 512)
        alpha = hd.convert('RGBA').getchannel('A')
        assert alpha.getextrema() == (0, 255)
        assert alpha.tobytes() == shadow.convert('RGBA').getchannel('A').tobytes()
        assert alpha.getbbox() is not None
        left, top, right, bottom = alpha.getbbox()
        assert 0 < left < right < hd.width and 0 < top < bottom < hd.height
    return assets


def check(entry, accepted):
    key, sample = entry['id'], entry['sample']
    assert sample == (key in SAMPLE_BOUNDS)
    root = SAMPLES/('v120' if sample else 'v1300')
    art = root/'art'
    grid = load(art/f'{key}.json')
    png = (art/f'{key}.png').read_bytes()
    assert (key, entry['name']) == (grid['id'], grid['name'])
    image, seq = decode(png, grid)
    bounds = SAMPLE_BOUNDS.get(key, (400, 1000))
    counts = [seq.count(str(i)) for i in range(6)]
    assert bounds[0] <= sum(counts) <= bounds[1]
    assert connected(grid['rows']), key
    metrics = palette_metrics(grid['palette'])
    assert len(metrics['pairwiseDeltaE00']) == 15
    assert metrics['passesMinimum20'], (key, metrics['minDeltaE00'])
    with Image.open(art/f'{key}-large.png') as large:
        assert large.mode == 'RGBA' and large.size == (image.width*12, image.height*12)
        assert large.tobytes() == image.resize(large.size, Image.Resampling.NEAREST).tobytes()
    if sample:
        rec = accepted[key]
        assert rec['name'] == entry['name'] and metrics['meetsStretch30']
        assert abs(metrics['minDeltaE00'] - rec['minDeltaE00']) < 1e-9
        assets = sample_assets(art, key, rec)
        traits = SAMPLE_TRAITS[key]
    else:
        assets = {key+ext: file_sha(art/(key+ext)) for ext in ('.json', '.png', '-large.png')}
        traits = grid['traits'].split('·', 1)[-1].strip()
        assert traits and entry['name'] in grid['traits']
    level = load(root/'data'/f'{key}.json')
    assert (level['id'], level['name']) == (entry['levelId'], entry['name'])
    assert level['order'] == (int(key[1:]) if sample else entry['order'])
    assert level['board']['width'] == image.width and level['board']['height'] == image.height
    assert level['board']['cells'] == [-1 if c == '.' else int(c) for c in seq]
    assert level['palette'] == grid['palette']
    assert len(level['queue']) == 4
    assert counts == [sum(ball['n'] for column in level['queue'] for ball in column if ball['c'] == c) for c in range(6)]
    signature = identity(entry, png, grid, image)
    row = {**signature, 'order':entry['order'], 'theme':THEMES[entry['category']], 'sample':sample,
           'width':image.width, 'height':image.height, 'valid':sum(counts), 'perColor':counts,
           'components4':1, 'rgbaMismatch':0, 'largeMismatch':0, 'traits':traits, **metrics,
           'assetRoot':art.relative_to(SAMPLES.parent).as_posix(), 'files':assets}
    return signature, row


def audit(root):
    old = list(baseline_rows(root))
    accepted = {r['id']:r for r in load(SAMPLES/'v120/audit/art.json')}
    entries = load(HERE.parent/'order.json')
    assert [r['order'] for r in entries] == list(range(126, 176))
    assert [r['category'] for r in entries] == ['prehistoric']*25 + ['insect']*25
    assert {r['id'] for r in entries if not r['sample']} == {f'N{j:02}' for j in range(1, 46)}
    assert {r['id'] for r in entries if r['sample']} == set(SAMPLE_BOUNDS)
    assert [r['name'] for r in entries if r['order'] in (139, 143)] == ['厚头龙', '肿头龙']
    signatures, rows = zip(*(check(row, accepted) for row in entries))
    unique = {}
    for key in old[0]:
        original = {r[key] for r in old}
        expansion = {r[key] for r in signatures}
        assert len(original) == 125 and len(expansion) == 50 and not original & expansion, key
        unique[key] = dict(baseline=125, expansion=50, union=175, overlaps=0)
    summary = {}
    for group, items in [('all', rows), ('new', [row for row in rows if not row['sample']]),
                         ('samples', [row for row in rows if row['sample']])]:
        summary[group] = dict(count=len(items), themes=dict(Counter(row['theme'] for row in items)),
                              pixels=sum(row['valid'] for row in items), minimum=min(row['valid'] for row in items),
                              maximum=max(row['valid'] for row in items), minimumDeltaE00=min(row['minDeltaE00'] for row in items),
                              pass20=sum(row['passesMinimum20'] for row in items), pass30=sum(row['meetsStretch30'] for row in items),
                              files=sum(len(row['files']) for row in items))
    return dict(baseline='remaster-125-v2-final', manifestSha256=BASE_HASH,
                orderSha256=file_sha(HERE.parent/'order.json'), summary=summary, uniqueness=unique,
                namingNote=DISPLAY_NOTE, records=rows)


def report(doc):
    rows = doc['records']
    total, new = doc['summary']['all'], doc['summary']['new']
    weakest = min(rows, key=lambda row:row['minDeltaE00'])
    pair = min(weakest['pairwiseDeltaE00'], key=lambda p:p['deltaE00'])
    lines = [
        '# 史前动物与昆虫 · 50 关美术核对',
        '',
        f"共 50 关，史前动物和昆虫各 25 关。45 张新图合计 {new['pixels']:,} 个有效像素，单张 {new['minimum']}–{new['maximum']} 格。5 张已验收样例保持原始字节，原画与剪影透明轮廓逐像素一致。新图交付原生 PNG、矩阵和 12 倍预览，本阶段未新增高清图鉴和剪影。",
        '',
        '## 本机检查结果',
        '',
        '- 全部 50 张图均为六色、单一四连通轮廓。原生图逐格与矩阵、关卡协议和调色板吻合，透明格全为零，实色格完全不透明。逐色球容量守恒。放大图与最近邻 12 倍显示一致。',
        f"- 每图实测 15 对颜色，共 750 对。50 张的最小 CIEDE2000 色差均达到 20，其中 {total['pass30']} 张达到 30。最接近的一对在第 {weakest['order']} 关{weakest['name']}，{pair['a']} 与 {pair['b']} 的色差为 {pair['deltaE00']:.2f}。请在真机重点查看这些颜色及下表低于 30 的条目。",
        '- 对照冻结清单重新解码原 125 张图。合并后 175 个展示名、动物 ID、关卡 ID、原生 PNG 文件摘要、原生 RGBA 尺寸及内容摘要、矩阵行摘要各自无重复。矩阵行摘要按紧凑 JSON 和 UTF-8 计算 SHA-256。',
        f'- {DISPLAY_NOTE}',
        '- 本项未测真机视觉体验。表中识别重点供策划逐关核对，不作为已通过人工验收的结论。',
        '',
        '## 逐关核对',
        '',
        'S 编号为原样例，N 编号为本批新增。尺寸按宽 × 高计，色差保留两位小数。完整精度、源文件路径、SHA-256 和各色格数见同目录 art-checks.json。',
        '',
        '|候选号|素材|展示名|画布|有效格|最小色差|识别重点|',
        '|---:|:---|:---|:---|---:|---:|:---|',
    ]
    for r in rows:
        lines.append(f"|{r['order']}|{r['id']}|{r['name']}|{r['width']}×{r['height']}|{r['valid']}|{r['minDeltaE00']:.2f}|{r['traits']}|")
    return '\n'.join(lines)+'\n'


if __name__ == '__main__':
    default = 'remaster-125-v2-final'
    roots = [p/default for p in HERE.parents] + [Path('D:/AnimalCatcher/v120-stage3-review')/default]
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('frozen', nargs='?', type=Path, default=next((p for p in roots if p.is_dir()), roots[-1]))
    cli.add_argument('--check-only', action='store_true')
    args = cli.parse_args()
    result = audit(args.frozen)
    files = {'art-checks.json':json.dumps(result, indent=2, ensure_ascii=False)+'\n', 'ART.md':report(result)}
    for name, text in files.items():
        path = HERE/name
        if args.check_only:
            assert path.read_text(encoding='utf8') == text
        else:
            path.write_bytes(text.encode('utf8'))
    print(json.dumps(result['summary'], ensure_ascii=True))
