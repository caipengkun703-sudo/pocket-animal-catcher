"""Read-only baselines, offline replay. Run python -B scripts/v1531/protect.py [review] [--rerun].

--rerun regenerates only the R1 legacy and content evidence. Requires the local
Stage 5.3 checkout with its dist-stage53 and generated catalog, and pinned
Stage 5.2, Stage 5.3, V1.1.0 and frozen content deliveries beside review.
"""
import hashlib
import importlib.util
import json
import subprocess
import sys
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = Path(next((s for s in sys.argv[1:] if not s.startswith('--')),
                'D:/AnimalCatcher/v120-stage5.3-r1-review')).resolve()
ROOT, REPORT = OUT.parent, OUT / 'reports'
CONTENT = REPORT / 'content'
OLD = ROOT / 'v120-stage5.3-review'
BASE = 'e6f1ba487415013f113a03c376f20e061ccf04ab'
ZIP = '42c5a09e9ee2f233b9fd2578004a671c5af150d17e7f3daedb69e91c1e8d86f0'
MANIFEST = '10a283fa264d2c026ad1487f1f08c897d9d77768769d65f52c491ebababeaa6f'
spec = importlib.util.spec_from_file_location('protect53', REPO / 'scripts/v1530/protection.py')
v53 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v53)
prior = v53.prior
prior.ROOT = v53.ROOT = ROOT
prior.REVIEW = ROOT / v53.STAGE52
v53.REPORTS = CONTENT
sha, git, check, read = prior.sha, prior.git, prior.check, v53.read


def check_source():
    git('merge-base', '--is-ancestor', BASE, 'HEAD')
    scopes = ['packages', 'game', 'campaign', 'levels', 'assets', 'wechat-minigame']
    allowed = {'wechat-minigame/ranking-open-data/index.js'}
    edits = set()
    for cmd in (['diff', '--cached', '--name-only', BASE], ['diff', '--name-only', BASE],
                ['ls-files', '--others', '--exclude-standard']):
        edits.update(git(*cmd, '--', *scopes).splitlines())
    check(not edits - allowed, sorted(edits - allowed))
    matched, changed = Counter(), {}
    for row in git('ls-tree', '-rz', BASE, '--', *scopes).rstrip('\0').split('\0'):
        entry, path = row.split('\t', 1)
        data = (REPO / path).read_bytes()
        blob = hashlib.sha1(f'blob {len(data)}\0'.encode('ascii') + data).hexdigest()
        if entry.split()[2] == blob:
            matched[path.split('/')[0]] += 1
        else:
            check(path in allowed, path)
            changed[path] = {'baseBlob': entry.split()[2], 'currentSha256': sha(REPO / path)}
    check(set(matched) == set(scopes) and set(changed) == edits, 'Git working tree and source bytes')
    trees = {path: git('rev-parse', BASE + ':' + path) for path in (
        'packages', 'game', 'campaign/v120-stage51', 'campaign/v120-stage52-art',
        'wechat-minigame/art/rc2', 'wechat-minigame/art/stage52')}
    for path in ('packages', 'wechat-minigame/art/rc2'):
        check(trees[path] == git('rev-parse', prior.STABLE + ':' + path), path)
    tags = {}
    for name, obj, commit in (
        ('v1.0.0', 'c90092b2fa00566789bd87893dc66cf154a889b7', '2c9e178022cf050398e6eb21eef78aca88fe6a3e'),
        ('v1.0.1', 'f8ed9d4e9e4072bf6c17aeefa26bea63d9206999', '5688526f9fc07d1ad193cabc5763ed50aec2fa56'),
        ('v1.1.0', prior.TAG, prior.STABLE)):
        check(git('rev-parse', 'refs/tags/' + name) == obj, name)
        check(git('rev-parse', f'refs/tags/{name}^{{}}') == commit, name)
        tags[name] = dict(object=obj, commit=commit)
    return dict(base=BASE, matchedFiles=sum(matched.values()), counts=matched,
                changes=changed, gitTrees=trees, tags=tags)


def check_archive():
    archive = ROOT / 'pocket-animal-catcher-v1.2.0-stage5.3-review.zip'
    check(sha(archive) == ZIP, archive)
    check(Path(str(archive) + '.sha256').read_text('utf-8-sig').split() == [ZIP, archive.name], 'SHA sidecar')
    rows = prior.pinned(OLD / 'SHA256SUMS.txt', MANIFEST)
    check(len(rows) == 17759, 'Stage 5.3 file count')
    with zipfile.ZipFile(archive) as z:
        check(len(z.namelist()) == len(rows) + 1, 'Stage 5.3 ZIP count')
        check(set(z.namelist()) == set(rows) | {'SHA256SUMS.txt'}, 'Stage 5.3 ZIP entries')
        check(hashlib.sha256(z.read('SHA256SUMS.txt')).hexdigest() == MANIFEST, 'SHA in ZIP')
        path = 'wechat-review/project.config.json'
        original = z.read(path)
        check(hashlib.sha256(original).hexdigest() == rows[path], 'project config in Stage 5.3 ZIP')
    # The local extracted 5.3 copy acquired IDE defaults after delivery. Pin this
    # specific drift only there. The archived and R1 config must match byte for byte.
    local = sha(OLD / path)
    drift = {}
    if local != rows[path]:
        check(local == 'f4f1f588fe7c657fa231ffbc3a2568c3ce784813407ffc7b7017482b5567737f', path)
        historical, expanded = json.loads(original), read(OLD / path)
        for key, value in historical.items():
            if key == 'setting':
                check(value.items() <= expanded[key].items(), 'Stage 5.3 project settings differ')
            else:
                check(value == expanded[key], key)
        drift[path] = dict(archive=rows[path], extracted=local,
                           addedFields=sorted(set(expanded) - set(historical)),
                           addedSettings=sorted(set(expanded['setting']) - set(historical['setting'])))
    prior.inventory(OLD, rows, ['SHA256SUMS.txt', 'wechat-review/' + prior.PREFERENCES])
    prior.verify(OLD, {**rows, path: local})
    check(read(OLD / 'reports/source-identity.json')['commit'] == BASE, 'export commit')
    wx = prior.subset(rows, 'wechat-review/')
    check(len(wx) == 487, 'review count')
    for dist in (v53.WX / 'dist-stage53', OUT / 'wechat-review'):
        prior.inventory(dist, wx, [prior.PREFERENCES])
        prior.verify(dist, wx)
    v52 = prior.pinned(prior.REVIEW / 'SHA256SUMS.txt', v53.MANIFEST52)
    v52_rank = prior.subset(v52, 'source/wechat-minigame/ranking-open-data/')
    check('index.js' in v52_rank and 'geometry.js' in v52_rank, 'Stage 5.2 ranking sources')
    prior.verify(prior.REVIEW / 'source/wechat-minigame/ranking-open-data', v52_rank)
    return dict(zipSha256=ZIP, zipBytes=archive.stat().st_size, manifestSha256=MANIFEST, localDrift=drift,
                stage53Files=len(rows), wechatFiles=len(wx), gameJs=wx['game.js'],
                ignoredPreference=prior.PREFERENCES)


def rerun():
    # Resolve only the build dependency from this checkout. All historical sources
    # (including the service, open domain and test harness) load from archived paths.
    js = """
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
const esbuild = import.meta.resolve('esbuild')
registerHooks({resolve(s,c,n){return n(s==='esbuild' ? esbuild : s,c)}})
console.log('Stage5.3 replay at',new Date().toISOString(),process.version,process.argv.slice(1),esbuild)
await import(pathToFileURL(process.argv[1]).href)
"""
    temp = ROOT / 'v120-stage5.3-r1-tools/legacy'
    temp.mkdir(parents=True, exist_ok=True)
    CONTENT.mkdir(parents=True, exist_ok=True)

    def run(log, *args):
        with log.open('wb') as stream:
            subprocess.run(['node', *args], check=True, cwd=REPO, stdout=stream, stderr=subprocess.STDOUT)
    run(REPORT / 'legacy-repro.log', '--input-type=module', '--eval', js,
        OLD / 'source/scripts/v1530/rank/evidence.mjs', temp,
        ROOT / 'v110-release/wechat-upload', prior.REVIEW / 'source')
    (REPORT / 'legacy-repro.json').write_bytes((temp / 'rank-evidence.json').read_bytes())
    run(CONTENT / 'audit.log', 'scripts/v1520/audit.mjs', OUT / 'wechat-review', CONTENT, '--stage53')
    run(CONTENT / 'art-audit.log', 'scripts/v1520/art/audit.mjs',
        ROOT / 'animal-catcher-210-art-v1.2.0-final', CONTENT,
        ROOT / 'v120-stage4.3-tools/node_modules/sharp', '--stage53')


def evidence(archive):
    repro = read(REPORT / 'legacy-repro.json')
    old = read(OLD / 'reports/rank-evidence.json')
    check(repro['at'] != old['at'], 'legacy run timestamp')
    for k in ('subjects', 'cases', 'splitKeys', 'boundaries', 'remainingWindow'):
        check(repro[k] == old[k], 'legacy evidence ' + k)
    races = repro['cases']
    deficits = [sum(r[v]['afterCheck'] < r[v]['high'] for r in races) for v in ('baseline', 'after')]
    check(len(races) == 12 and deficits == [8, 5], 'known race outcomes')
    audit = read(CONTENT / 'audit.json')
    reference = read(OLD / 'reports/audit.json')
    check(audit['checkedAt'] != reference['checkedAt'], 'content rerun timestamp')
    check({**audit, 'checkedAt': None} == {**reference, 'checkedAt': None}, 'audit equivalence')
    check(audit['gameJs'] == archive['gameJs'], 'audited build')
    check(audit['storage'] == 'pocket.animals.53.r1:' and audit['blockedStorageAttempts'] == 27,
          'review isolation')
    for file in ('replay.json', 'art-audit.json'):
        check(read(CONTENT / file)['rows'] == read(OLD / 'reports' / file)['rows'], file)
    replay = v53.records()
    return dict(replay=replay, legacy=dict(at=repro['at'], scenarios=len(races),
                afterStage52=deficits[0], afterStage53=deficits[1], matchingEvents=True),
                checkedAt=audit['checkedAt'], catalog=audit['catalog'],
                storage=audit['storage'], blockedStorageAttempts=audit['blockedStorageAttempts'],
                deniedMethods=len(audit['blockedPermissions']))


def main():
    check(OUT not in (ROOT / name for name in ('v120-stage5.2-review', 'v120-stage5.3-review', 'v110-release')),
          'output must be independent')
    archive = check_archive()
    stable, frozen = prior.stable_release(), prior.frozen_inputs()
    if '--rerun' in sys.argv:
        rerun()
    facts = evidence(archive)
    source = check_source()
    when = datetime.now(timezone.utc).isoformat()
    data = dict(verifiedAt=when, protected=source, stable=stable, frozen=frozen, stage53=archive, **facts)
    (REPORT / 'protection.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', 'utf-8')
    replay = facts['replay']
    note = ('历史展开目录的 wechat-review/project.config.json 含附加的本机开发者工具设置，'
            '与原 ZIP 不同。原配置键值均保留，额外字段和两份摘要见 protection.json 中的 localDrift。'
            '旧展开目录保持原样，R1 使用 ZIP 原始配置。' if archive['localDrift'] else '历史展开目录与交付清单一致。')
    text = f"""# Stage 5.3-R1 冻结内容及历史版本保护

**本地 210 关复演通过，Stage 5.3 隔离试玩目录沿用原有 {archive['wechatFiles']} 份运行文件。** 该目录关闭开放数据域、排行写入和真实广告。它用于核对玩法及隔离边界，不提供真实排行验证。本报告未对微信服务器或真实账号进行操作。

## 保护范围

| 检查对象 | 结果 |
|---|---|
| Stage 5.3 源码 | 基线 `{BASE}`。对照 Git 暂存区、工作区、未跟踪文件与实际文件字节。在 packages、game、campaign、levels、assets 和 wechat-minigame 中，{source['matchedFiles']:,} 份文件保持一致 |
| 上述范围内的差异 | {', '.join(source['changes']) or '无'} |
| 共享模块 packages | Git 树 `{source['gitTrees']['packages']}` 与 V1.1.0 相同 |
| 冻结数据与美术 | 逐文件核验 {frozen[0]['files']:,} 份内容与 {frozen[1]['files']:,} 份美术，目录集合及 SHA-256 一致 |
| 隔离验收 | 试玩副本及 dist-stage53 与历史交付清单逐文件相同。仅排除本机偏好 {archive['ignoredPreference']}。保留独立存档前缀 `{facts['storage']}`，{facts['blockedStorageAttempts']} 次越界读写删除均被拦截，禁用 {facts['deniedMethods']} 个接口 |
| 历史版本 | 三个标签 v1.0.0、v1.0.1、v1.1.0 的对象及目标未变。稳定分支 release/v1.1.0 工作区干净。复核 {stable['backupEntries']} 份原备份和 {stable['originalFilesVerified']} 份发布原件 |
| Stage 5.3 交付 | 核验原 ZIP、外部校验文件、包内清单及 {archive['stage53Files']:,} 份历史文件。原 ZIP SHA-256 为 `{ZIP}` |

{note}

## 210 关离线复演

读取隔离包与同版内容目录，逐一核对动物和关卡 ID、分类顺序、六色容量、队列、绑定、难度、像素矩阵及通关证明。使用客户端会话代码复演，七类各 30 关。轻松 32、普通 48、困难 83、挑战 47。

- {replay['wins']} 关五槽无道具通关，共 {replay['steps']:,} 步，最高占用 {replay['peak']} 槽，剩余像素 {replay['remaining']}。{replay['doublePicks']} 次双选，{replay['parallelTurns']:,} 步并行吸附。
- 210 张原画、210 张剪影、7 座浮岛均与冻结映射相符。母版与运行文件的透明度差异为 {replay['alphaDifferences']} 个像素。
- 运行目录摘要 `{facts['catalog']}`，试玩 game.js 摘要 `{archive['gameJs']}`。

[逐关结果](content/replay.csv) · [复演记录](content/replay.json) · [隔离检查](content/audit.json) · [逐图核对](content/art.md) · [摘要及标签对象](protection.json)

## 历史冲突对照

本次于 {facts['legacy']['at']} 在本地内存表重跑 Stage 5.3 交付源码的 12 组跨设备时序，旧客户端来自 V1.1.0 上传目录。日志中左侧和右侧分别代表 Stage 5.2、Stage 5.3，三个值依次代表双端写入后、自动回读后、高分设备再次展示后。自动回读后低于高分的组数分别为 8 和 5。事件序列与历史记录一致。这里仅展示整改前的复现结果。

[原始事件](legacy-repro.json) · [运行日志](legacy-repro.log)
"""
    (REPORT / 'protection.md').write_text(text, 'utf-8')
    print(f"PASS {source['matchedFiles']} protected, {len(source['changes'])} ranking edits, "
          f"{archive['wechatFiles']} identical review files, {replay['wins']} wins, {replay['art']} images.")


if __name__ == '__main__':
    main()
