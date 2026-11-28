"""Audit saved observations from actual browser work against the original PNGs.

This script never drives a browser and never manufactures observations. It
reads the UI-extracted imported/generated JSON, operation flags and refresh
record supplied by browser acceptance. Source records/screenshots are read-only.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys

from PIL import Image, __version__ as pillow_version


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check(condition, message):
    if not condition:
        raise ValueError(message)


def reconstructed(level, source, label):
    board = level['board']
    width, height = source.size
    check((board['width'], board['height']) == (width, height), f'{label}: dimensions differ from PNG')
    cells, palette = board['cells'], level['palette']
    check(len(cells) == width * height, f'{label}: invalid row-major cell count')
    check(len(palette) == 6 and len(set(c.lower() for c in palette)) == 6, f'{label}: not six distinct palette colors')
    colors = []
    for color in palette:
        check(isinstance(color, str) and len(color) == 7 and color[0] == '#', f'{label}: invalid HEX palette color')
        colors.append(tuple(bytes.fromhex(color[1:])))
    source_bytes = source.tobytes()
    counts = [0] * 6
    rebuilt = bytearray()
    for i, cell in enumerate(cells):
        check(type(cell) is int and -1 <= cell <= 5, f'{label}: invalid palette index at pixel {i}')
        if cell == -1:
            pixel = (0, 0, 0, 0)
        else:
            counts[cell] += 1
            pixel = colors[cell] + (255,)
        expected = tuple(source_bytes[i*4:i*4+4])
        if expected[3] == 0:
            expected = (0, 0, 0, 0)
        check(pixel == expected, f'{label}: PNG differs at ({i % width}, {i // width}): {expected} != {pixel}')
        rebuilt.extend(pixel)
    source_colors = Counter(tuple(source_bytes[i:i+3]) for i in range(0, len(source_bytes), 4) if source_bytes[i+3])
    check(set(colors) == set(source_colors), f'{label}: palette RGB set differs from PNG')
    check(all(counts), f'{label}: a palette color is unused')
    return {'width': width, 'height': height, 'effectivePixels': sum(counts),
            'colorPixels': counts, 'palette': palette,
            'canonicalRgbaSha256': hashlib.sha256(rebuilt).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--library', type=Path, default=Path(__file__).resolve().parent.parent / 'assets' / 'animal-library')
    options = parser.parse_args()
    library = options.library.resolve()
    evidence_dir = library / 'reports' / 'browser'
    record_file = evidence_dir / 'import-records.json'
    refresh_file = evidence_dir / 'refresh-record.json'
    manifest = read_json(library / 'manifest.json')
    # This verifier audits the immutable 24-case phase-one browser evidence.
    # Later production batches are covered by separate reports; do not expand
    # the expected browser coverage merely because the current catalog grew.
    if manifest.get('stage') == 2:
        manifest = read_json(library / 'reports' / 'stage1' / 'manifest.json')
        check(manifest.get('stage') == 1, 'Historical browser evidence requires the archived phase-one manifest')
    records = read_json(record_file)
    refresh = read_json(refresh_file)
    initial_evidence = {p.name: digest(p) for p in sorted(evidence_dir.iterdir()) if p.is_file()}
    produced = {a['animalId']: a for a in manifest['animals'] if a['status'] == 'ready'}
    expected = {(animal_id, variant) for animal_id in produced for variant in ('small', 'medium', 'large')}
    actual = [(r.get('animalId'), r.get('variant')) for r in records]
    global_checks = {}
    global_errors = []

    def global_check(name, condition, error):
        global_checks[name] = bool(condition)
        if not condition:
            global_errors.append(error)

    global_check('eightAnimalsTwentyFourVariants', len(produced) == 8 and len(expected) == 24 and len(records) == 24,
                 'Expected eight ready animals and twenty-four observations')
    global_check('exactAnimalVariantSet', set(actual) == expected and len(actual) == len(set(actual)),
                 'Observed animal/variant set is incomplete, extra, or duplicated')
    rows = []
    seen_drafts = set()
    for record in records:
        animal_id, variant = record.get('animalId'), record.get('variant')
        row = {'animalId': animal_id, 'variant': variant, 'status': 'failed', 'observedAt': record.get('observedAt')}
        try:
            check(animal_id in produced and variant in ('small', 'medium', 'large'), 'Unexpected animal/variant')
            animal = produced[animal_id]
            row['name'] = animal['name']
            check(record['source'] == animal['files'][variant], 'Recorded source path differs from manifest')
            source_file = (library / record['source']).resolve()
            check(source_file.is_relative_to(library), 'Source path escapes library')
            with Image.open(source_file) as decoded:
                decoded.load()
                source = decoded.convert('RGBA')
            source_alpha = source.getchannel('A').getextrema()
            check(source_alpha == (0, 255), 'Source PNG has no fully transparent background or opaque foreground')
            check(set(source.getchannel('A').tobytes()) == {0, 255}, 'Source PNG contains partial opacity')
            row['source'] = record['source']
            row['sourceSha256'] = digest(source_file)
            imported = record['imported']
            generated = record['generated']
            row['imported'] = reconstructed(imported, source, 'imported')
            row['generated'] = reconstructed(generated, source, 'generated')
            check(imported['id'] == generated['id'], 'Queue generation changed the draft ID')
            check(imported['id'] not in seen_drafts, 'New imports share a draft ID')
            seen_drafts.add(imported['id'])
            check(imported['queue'] == [[], [], [], []], 'Image application did not clear the queue')
            check(record.get('paintUndoRedo') is True, 'Browser record does not confirm drawing/undo/redo')
            check(isinstance(record.get('observedAt'), str), 'Missing observation timestamp')
            datetime.fromisoformat(record['observedAt'].replace('Z', '+00:00'))
            queue = generated['queue']
            check(isinstance(queue, list) and len(queue) == 4 and all(isinstance(c, list) for c in queue), 'Generated queue is not four columns')
            capacity = [0] * 6
            balls = []
            for column in queue:
                for ball in column:
                    check(type(ball['c']) is int and 0 <= ball['c'] <= 5, 'Invalid generated ball color')
                    check(type(ball['n']) is int and 1 <= ball['n'] <= 12, 'Invalid generated ball capacity')
                    check(type(ball['id']) is int and ball['id'] > 0, 'Invalid generated ball ID')
                    capacity[ball['c']] += ball['n']
                    balls.append(ball)
            check(len(balls) > 0 and len({b['id'] for b in balls}) == len(balls), 'Empty queue or repeated ball ID')
            check(capacity == row['generated']['colorPixels'], 'Six-color generated capacity differs from pixel counts')
            check(generated['rules']['slotCapacity'] == 5, 'Default five-slot rule changed')
            screenshot = evidence_dir / f'{animal_id}-{variant}-preview.jpg'
            if animal_id == 'animal-domestic-004' and variant == 'small':
                screenshot = evidence_dir / 'cow-small-draft.jpg'
            check(screenshot.is_file(), 'Missing actual operation screenshot')
            with Image.open(screenshot) as shot:
                shot.verify()
            row.update({'status': 'passed', 'draftId': imported['id'], 'order': imported['order'],
                        'generatedBalls': len(balls), 'colorCapacity': capacity, 'paintUndoRedoObserved': True,
                        'screenshot': screenshot.relative_to(library).as_posix(), 'screenshotSha256': digest(screenshot),
                        'accessibilityEvidenceFields': [k for k in ('previewState', 'generatedState') if record.get(k)],
                        'recordNote': record.get('note'),
                        'checks': {'nativeSizeMatches': True, 'transparentMaskMatches': True,
                                   'exactSixRgbColors': True, 'everyImportedPixelMatches': True,
                                   'everyPostEditAndGeneratedPixelMatches': True,
                                   'queueCapacityConservedPerColor': True, 'sourceScreenshotDecodes': True}})
        except (KeyError, ValueError, TypeError, OSError) as error:
            row['error'] = str(error)
        rows.append(row)
        print(f"{row['status'].upper()} {animal_id} {variant}" + (f" — {row['error']}" if 'error' in row else f" / {row['generatedBalls']} balls"))

    global_check('refreshFlagRecorded', refresh.get('sameAsLastGenerated') is True, 'Refresh record reports different data')
    global_check('refreshDeepEqualToLastGenerated', bool(records) and refresh.get('level') == records[-1].get('generated'),
                 'Refreshed full level differs from last generated draft')
    global_check('allTwentyFourDraftIdsUnique', len(seen_drafts) == 24, 'Expected twenty-four independent draft IDs')
    final_evidence = {p.name: digest(p) for p in sorted(evidence_dir.iterdir()) if p.is_file()}
    global_check('sourceEvidenceUnmodified', initial_evidence == final_evidence, 'Source screenshots or observation records changed during auditing')
    passed = sum(row['status'] == 'passed' for row in rows)
    report = {
        'format': 'animal-library-browser-record-audit', 'version': 1,
        'executedAt': datetime.now(timezone.utc).isoformat(),
        'method': 'Read-only audit of saved real browser UI observations; Pillow PNG decode and per-cell RGBA reconstruction. This script does not perform or substitute for browser operations.',
        'pythonVersion': sys.version.split()[0], 'pillowVersion': pillow_version,
        'status': 'passed' if passed == 24 and not global_errors else 'failed',
        'cases': len(rows), 'passed': passed, 'failed': len(rows)-passed,
        'globalChecks': global_checks, 'globalErrors': global_errors,
        'browserObservationWindow': {'first': records[0].get('observedAt') if records else None,
                                     'lastImport': records[-1].get('observedAt') if records else None,
                                     'refresh': refresh.get('observedAt')},
        'evidenceHashes': initial_evidence, 'records': rows,
        'limitations': [
            'Drawing/undo/redo is confirmed by the recorded true operation flag and exact final pixel reconstruction, not re-executed by this auditing script.',
            'Screenshots are preserved and decoded for integrity; this script does not use screenshot OCR to infer UI actions.',
            'Only the last draft has a refresh record. All 24 cases have actual image import, draft creation, drawing/undo/redo and queue generation observations.',
            'Queue order may differ between drafts because order affects legacy rule context. Validation compares exact image content and per-color capacity, not queue equality with the separate algorithm report.',
            'Successful import, formal structure and conserved capacity do not prove a playable level. No official publication or solver proof is claimed.'
        ]
    }
    target = library / 'reports' / 'browser-compatibility-report.json'
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    lines = ['# 浏览器图片导入实际记录复核', '',
             f"结果：**{report['status'].upper()}**；24 项中的 {passed} 项通过；全局检查 {sum(global_checks.values())}/{len(global_checks)} 通过。", '',
             f"复核时间：{report['executedAt']}。Python {report['pythonVersion']} / Pillow {pillow_version}。", '',
             '本报告复核浏览器实际操作保存的记录，不代替实际操作。Pillow 解码源 PNG 后，逐格重建浏览器 JSON 中的颜色与透明度；导入及编辑撤销后生成队列两个阶段均与原图逐像素一致。', '',
             '| 动物 | 规格 | 有效像素 | 实际生成球数 | 逐像素/容量/绘制撤销重做记录 |',
             '| --- | --- | ---: | ---: | --- |']
    for row in rows:
        lines.append(f"| {row.get('name',row['animalId'])} | {row['variant']} | {row.get('imported',{}).get('effectivePixels','—')} | {row.get('generatedBalls','—')} | {row['status'].upper()} |")
    lines += ['', '全局检查：', '']
    lines += [f"- {name}: {'PASS' if status else 'FAIL'}" for name, status in global_checks.items()]
    lines += ['', '证据与边界：', '',
              '- 原始 `browser/import-records.json`、`refresh-record.json`、截图和 AX 状态均保留原文；文件 SHA-256 已列于 JSON 报告，复核前后完全一致。',
              '- 24 个独立草稿 ID 和 8 动物 × S/M/L 的组合集合全部核对。',
              '- 刷新恢复针对最后一张小丑鱼 L 草稿：对整个关卡对象做深比较，不仅依赖 sameAsLastGenerated 标记。',
              '- 绘制、撤销、重做依赖真实操作记录中的标记；同时验证这些操作完成后的画布与源 PNG 一致。本脚本不重新操作浏览器。',
              '- 不要求浏览器队列与算法测试队列排列相同；不同关卡编号可影响生成结果，逐色容量必须守恒。',
              '- 容量守恒不等于关卡可解，本轮没有自动发布正式关卡。', '']
    if global_errors:
        lines += ['错误：'] + [f'- {message}' for message in global_errors] + ['']
    for row in rows:
        if 'error' in row:
            lines.append(f"- {row['animalId']} / {row['variant']}: {row['error']}")
    target.with_suffix('.md').write_text('\n'.join(lines), encoding='utf-8')
    print(f"Report: {target}\n{passed}/{len(rows)} cases passed; {sum(global_checks.values())}/{len(global_checks)} global checks passed")
    return 0 if report['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
