"""Read-only audits against the archived Stage 5.2 package and the Stage 5.3 local review build.

  python -B scripts/v1530/protection.py D:/AnimalCatcher/v120-stage5.3-review
Run the two offline reports in scripts/v1520 with --stage53 first.
"""
import csv
import hashlib
import importlib.util
import json
import sys
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
REVIEW = Path(sys.argv[1] if len(sys.argv) > 1 else 'D:/AnimalCatcher/v120-stage5.3-review').resolve()
ROOT = REVIEW.parent
REPORTS = REVIEW / 'reports'
WX = REPO / 'wechat-minigame'
BASE = '0a5d16585ac73b77a9dc9cc27ab84359f7891c10'
STAGE52 = 'v120-stage5.2-review'
MANIFEST52 = '673095045ae8bfde982bba329d42a14b89d2df27dc4c881929552ab622a66bba'
ZIP52 = 'ced300556c4aea94e52acb320b81631f1ae150506a542e8afffe80a7f47e21c1'
COUNTS = {'轻松': 32, '普通': 48, '困难': 83, '挑战': 47}
# Keep the pre-existing pinned hashes and release checks in one place.
spec = importlib.util.spec_from_file_location('stage52_protection', REPO / 'scripts/v1520/protection.py')
prior = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prior)
prior.ROOT = ROOT
prior.REVIEW = ROOT / STAGE52
sha, git, check = prior.sha, prior.git, prior.check
PREF = prior.PREFERENCES


def read(path):
    return json.loads(path.read_bytes())


def protected_modules():
    scopes = ['packages', 'game', 'campaign', 'levels', 'assets', 'scripts/v1510', 'scripts/v1520', 'wechat-minigame']
    # Explicit paths only. Do not exclude ranking, ad policy, or shared rules by directory.
    allowed = {
        'scripts/v1520/' + path for path in (
            'integration.mjs', 'audit.mjs', 'art/audit.mjs', 'web/check.mjs', 'web/driver.mjs', 'web/install.mjs')
    } | {
        'wechat-minigame/' + path for path in (
            'build.mjs', 'ranking-open-data/index.js', 'src/gallery-images.ts', 'src/main.ts', 'src/wechat-video.ts')
    }
    git('merge-base', '--is-ancestor', BASE, 'HEAD')
    changes = set()
    for query in (['diff', '--cached', '--name-only', BASE], ['diff', '--name-only', BASE],
                  ['ls-files', '--others', '--exclude-standard']):
        diff = set(git(*query, '--', *scopes).splitlines())
        check(not (diff - allowed), sorted(diff - allowed))
        changes.update(diff)
    rows = git('ls-tree', '-rz', BASE, '--', *scopes).rstrip('\0').split('\0')
    counts = Counter()
    edited = {}
    for row in rows:
        entry, path = row.split('\t', 1)
        source = entry.split()[2]
        data = (REPO / path).read_bytes()
        actual = hashlib.sha1(f'blob {len(data)}\0'.encode('ascii') + data).hexdigest()
        if actual != source:
            check(path in allowed, path)
            edited[path] = {'stage52Blob': source, 'currentBlob': actual,
                            'currentSHA256': hashlib.sha256(data).hexdigest()}
        else:
            counts[next(s for s in scopes if path.startswith(s + '/'))] += 1
    check(set(counts) == set(scopes), 'missing scope')
    check(set(edited) == changes, 'source difference mismatch')
    trees = {name: git('rev-parse', BASE + ':' + name) for name in (
        'packages', 'game', 'campaign/v120-stage51', 'campaign/v120-stage52-art',
        'wechat-minigame/art/rc2', 'wechat-minigame/art/stage52')}
    for path in ('packages', 'wechat-minigame/art/rc2'):
        check(trees[path] == git('rev-parse', prior.STABLE + ':' + path), path)
    return dict(base=BASE, protectedFiles=sum(counts.values()), counts=counts, gitTrees=trees,
                changes=edited)


def stage52_archive():
    archive = ROOT / 'pocket-animal-catcher-v1.2.0-stage5.2-review.zip'
    folder = ROOT / STAGE52
    check(sha(archive) == ZIP52, archive)
    check(Path(str(archive) + '.sha256').read_text('utf-8-sig').split() == [ZIP52, archive.name], 'ZIP sidecar')
    rows = prior.pinned(folder / 'SHA256SUMS.txt', MANIFEST52)
    check(len(rows) == 17669, 'Stage5.2 file count')
    with zipfile.ZipFile(archive) as saved:
        check(len(saved.namelist()) == len(rows) + 1, 'ZIP count')
        check(set(saved.namelist()) == set(rows) | {'SHA256SUMS.txt'}, 'ZIP inventory')
        check(hashlib.sha256(saved.read('SHA256SUMS.txt')).hexdigest() == MANIFEST52, 'ZIP manifest')
    prior.inventory(folder, rows, ['SHA256SUMS.txt', 'wechat-review/' + PREF])
    prior.verify(folder, rows)
    check(read(folder / 'reports/source-identity.json')['commit'] == BASE, 'Stage5.2 source commit')
    wx = prior.subset(rows, 'wechat-review/')
    check(len(wx) == 488, 'Stage5.2 WeChat count')
    # The previous compiled output remains untouched alongside dist-stage53.
    prior.inventory(WX / 'dist-stage52', wx, [PREF])
    prior.verify(WX / 'dist-stage52', wx)
    return (dict(directory=STAGE52 + '/wechat-review', files=len(wx), manifestSha256=MANIFEST52,
                 extractedFiles=len(rows), gameJsSha256=wx['game.js'], archive=archive.name,
                 archiveBytes=archive.stat().st_size, archiveSha256=ZIP52), wx)


def packaged(original):
    output = WX / 'dist-stage53'
    rows = {file.relative_to(output).as_posix(): sha(file) for file in output.rglob('*')
            if file.is_file() and file.relative_to(output).as_posix() != PREF}
    removed = 'assets/rc2/cube.webp.bin'
    check(original[removed] == 'a80e1b2bc2ecf798fab41975bc31edb0080d482dc8863dccb0f21be70d4f9654', removed)
    check(set(rows) == set(original) - {removed}, 'only the unused cube icon may be omitted')
    check('cube.webp' not in (output / 'game.js').read_text('utf-8'), 'unused prototype icon referenced')
    check('cube.webp' not in (WX / 'dist-stage52/game.js').read_text('utf-8'), 'prior prototype icon referenced')
    changes = sorted(k for k in rows if original[k] != rows[k])
    check(changes == ['game.js', 'project.config.json'], changes)
    prior.inventory(REVIEW / 'wechat-review', rows, [PREF])
    prior.verify(REVIEW / 'wechat-review', rows)
    audit = read(REPORTS / 'audit.json')
    baseline = read(ROOT / STAGE52 / 'reports/audit.json')
    check(audit['gameJs'] == rows['game.js'], 'different build audited')
    check(audit['storage'] == 'pocket.animals.53.r1:', 'review environment')
    check(audit['catalog'] == baseline['catalog'] == sha(WX / 'generated/runtime-stage53.json'), 'runtime catalog')
    check(sum((output / p).stat().st_size for p in rows) == audit['packageBytesWithConfig'], 'package size')
    for key in ('categories', 'labels', 'unchangedStages', 'artPaths', 'pixels', 'balls', 'activations',
                'doublePicks', 'parallelTurns', 'steps', 'frames', 'remaining', 'peak', 'wins'):
        check(audit[key] == baseline[key], 'Stage5.2 and 5.3 differ in ' + key)
    with (REPORTS / 'wechat-files.sha256').open('w', encoding='utf-8', newline='\n') as f:
        for path, h in sorted(rows.items()):
            f.write(h + '  ' + path + '\n')
    return dict(files=len(rows), changed=changes, removed=removed,
                removedBytes=(WX / 'dist-stage52' / removed).stat().st_size, sameFiles=len(rows)-len(changes), gameJs=rows['game.js'],
                catalog=audit['catalog'], packageBytesWithConfig=audit['packageBytesWithConfig'])


def records():
    content = read(ROOT / 'animal-catcher-210-v1.2.0-final/index.json')['levels']
    approved = read(ROOT / 'animal-catcher-210-art-v1.2.0-final/art/manifest.json')['animals']
    result = read(REPORTS / 'replay.json')
    check(result == read(ROOT / STAGE52 / 'reports/replay.json'), 'Stage5.2 replay changes')
    images = read(REPORTS / 'art-audit.json')
    check(images['rows'] == read(ROOT / STAGE52 / 'reports/art-audit.json')['rows'], 'Stage5.2 image changes')
    rows = result['rows']
    check(len(rows) == len(content) == len(approved) == 210, '210 levels')
    check(all(len({r[k] for r in rows}) == 210 for k in ('levelId', 'animalId', 'order')), 'stable identities')
    check(Counter(r['label'] for r in rows) == COUNTS, 'difficulty')
    for category in ('domestic', 'forest', 'grassland', 'ocean', 'zoo', 'prehistoric', 'insect'):
        check(sorted(r['categoryOrder'] for r in rows if r['categoryId'] == category) == list(range(1, 31)), category)
    by_animal = {a['animalId']: a for a in approved}
    for n, (r, c) in enumerate(zip(rows, content), 1):
        a = by_animal[r['animalId']]
        for k in ('animalId', 'levelId', 'categoryOrder', 'name', 'V2', 'label'):
            check(r[k] == c[k] == a[k], (n, k))
        check(r['order'] == c['displayOrder'] == a['displayOrder'] == n, n)
        check(r['categoryId'] == c['category'] == a['category'], n)
        check(a['pixel']['sha256'] == c['art']['pixel']['sha256'], n)
        check(a['pixel']['width'] == c['width'] and a['pixel']['height'] == c['height'], n)
        check(r['sourceSha256'] == c['data']['sha256'] and r['proofSha256'] == c['proof']['sha256'], n)
        for k in ('pixels', 'balls', 'steps', 'peak', 'activations', 'doublePicks', 'fingerprint',
                  'queueSha256', 'bindingsSha256', 'boardSha256'):
            check(r[k] == c[k], (n, k))
        check(r['paletteCounts'] == c['colors'] and len(c['colors']) == 6, n)
        check(r['verdict'] == 'win' and r['remaining'] == 0 and r['peak'] <= 5, n)
    with (REPORTS / 'replay.csv').open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    return dict(**result['summary'], uniqueAnimalIds=len(by_animal), labels=COUNTS,
                replaySha256=sha(REPORTS / 'replay.json'), passedRows=len(rows),
                art=images['summary']['totalImages'], alphaDifferences=images['summary']['alphaDifferences'])


def report(data):
    code = data['protected']
    stable = data['stable']
    old = data['previous'][-1]
    build = data['build']
    replay = data['replay']
    f = data['verifiedSources']
    text = f"""# Stage 5.3 · 210 关保护与五槽通关复演

**210 关全部通关，剩余像素为 0。** 在本地使用验收构建的关卡目录和微信客户端会话代码重放冻结证明，另用两套冻结目录自带的验证程序复核。以下为自动化验证，微信真机运行另行验收。

## 内容复验

| 项目 | 本轮结果 |
|---|---|
| 身份及顺序 | 210 个独立动物 ID、210 个独立关卡 ID，全局顺序 1–210 连续。七类分别核验类内编号 1–30 |
| 难度 | 轻松 32、普通 48、困难 83、挑战 47，逐关 V2 和标签与冻结索引相同 |
| 通关 | {replay['wins']} 关、{replay['steps']:,} 次选择和 {replay['frames']:,} 个状态，最多 {replay['peak']} 个普通槽位，无道具、广告及救援 |
| 容量与绑定 | {replay['pixels']:,} 格有效像素、{replay['balls']:,} 个球，逐色容量守恒。绑定首次激活 {replay['activations']} 次，双球选择 {replay['doublePicks']} 次 |
| 并行吸附 | {replay['parallelTurns']:,} 次操作涉及多个球吸附。此处统计引擎事件，未据此推算手机帧率 |
| 图像 | 210 张原生像素画逐项匹配内容与美术两份冻结清单。{replay['art']} 张图鉴及浮岛运行文件与上一版逐件一致，透明度差异 {replay['alphaDifferences']} |

对初始绑定及首次动态激活检查相邻列、第一行对第二行的斜向关系。合法绑定补位后的横向排列保留。双选前检查双方列首、空槽至少两个。逐步比较矩阵、四列队列、有球槽位、胜负状态和证明帧。这里的帧是棋局快照。校验每格仅被对应颜色吸附一次，核对首通与库存。Stage 5.3 紧凑目录与打包前 JSON 逐项和序列化结果均相等，构建脚本内 210 个矩阵编码和 840 列队列编码全部可查。

[逐关结果 CSV](replay.csv) · [重放明细](replay.json) · [运行包审核](audit.json) · [图像检查](art.md) · [保护记录](protection.json)

## 冻结数据和上版交付

| 目录 | 核对的文件 | SHA-256 清单摘要 |
|---|---:|---|
"""
    for row in f:
        text += f"| {row['name']} | {row['files']:,} | {row['sha256']} |\n"
    for row in data['previous']:
        text += f"| {row['directory']} | {row['files']:,} | {row['manifestSha256']} |\n"
    text += f"""
两套冻结目录逐文件对照清单并检查缺失或多余文件。[关卡基线验证日志](../logs/frozen-stage34.log)保留当时的美术待办状态。当前美术以[图鉴基线验证日志](../logs/frozen-stage43.log)为准，210 组均已验收，未发现占位资源。

- Stage 5.2 原交付 ZIP 共 {old['archiveBytes']:,} 字节，文件和原摘要文件及固定摘要相符，SHA-256 为 {old['archiveSha256']}。比对压缩包内清单和文件名，再逐件核验原解包目录 {old['extractedFiles']:,} 个文件及上版微信构建目录的 {old['files']} 个文件。
- Stage 5.3 的 dist-stage53 与交付 wechat-review 共 {build['files']} 个项目文件逐字节匹配。对照 Stage 5.2，{build['sameFiles']} 个完全相同，同名文件仅 game.js 及 project.config.json 不同。微信目录忽略本机偏好文件 {PREF}。[运行包 SHA-256 清单](wechat-files.sha256)
- 新版 game.js 的摘要为 {build['gameJs']}。关卡目录摘要为 {build['catalog']}。重放结果文件摘要为 {replay['replaySha256']}。后两项与原交付一致。

## 代码与稳定版保护

以 Stage 5.2 提交 {BASE} 为准，核对 packages、game、campaign、levels、assets、scripts/v1510、scripts/v1520、wechat-minigame 路径。{code['protectedFiles']:,} 个受保护文件和原 Git 对象一致。实际变化的 {len(code['changes'])} 个文件在保护记录中单独列出，涵盖验收构建入口、资源缓存、广告适配、开放数据域和配套核查工具。本文件不对这些差异作业务验收。共享模块 packages 的 Git 树仍为 {code['gitTrees']['packages']}。

稳定分支 release/v1.1.0 工作区干净，提交 {stable['commit']}，标签 {stable['tag']} 仍指向该提交。按原清单复验 {stable['backupEntries']} 个备份及 {stable['originalFilesVerified']} 个发布文件，其中包含 {stable['wechatUploadFiles']} 个原微信上传文件。V1.1.0 发布 ZIP 摘要为 {stable['zipSha256']}。另核对 36 张 RC2 贴图母版、历史版的 35 张运行贴图与游戏圈原生 PNG。

首次沿用上版 35 张 RC2 贴图的清单检查时，[差异记录](../logs/protection-initial.log)指向唯一未打包的文件 {build['removed']}。核实该图标为原型遗留资源，两个版本的游戏脚本均无该路径，原件和历史包仍保留。复验明确限定仅可排除此项，节省 {build['removedBytes']:,} 字节。本版 34 张 RC2 贴图和游戏圈 PNG 均与上版一致。

[本轮会话重放日志](../logs/audit.log) · [本轮美术验证日志](../logs/art.log)
"""
    (REPORTS / 'protection.md').write_text(text, encoding='utf-8')


def main():
    protected = protected_modules()
    stable = prior.stable_release()
    frozen = prior.frozen_inputs()
    previous = prior.previous_reviews()
    old, original = stage52_archive()
    rc2 = prior.rc2_textures(previous)
    previous.append(old)
    build = packaged(original)
    replay = records()
    data = dict(verifiedAt=datetime.now(timezone.utc).isoformat(), protected=protected, stable=stable,
                verifiedSources=frozen, previous=previous, ignoredWeChatPreference=PREF, rc2=rc2,
                build=build, replay=replay)
    report(data)
    (REPORTS / 'protection.json').write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f"PASS {protected['protectedFiles']} unchanged, {len(protected['changes'])} approved paths changed, "
          f"{stable['backupEntries']} backups, {stable['originalFilesVerified']} release files, "
          f"{sum(r['files'] for r in frozen)} frozen files, {old['extractedFiles']} prior files and original ZIP, "
          f"{build['files']} Stage5.3 files, {replay['passedRows']} replays, {replay['art']} textures.")
    print('Build SHA-256', build['gameJs'])


if __name__ == '__main__':
    main()
