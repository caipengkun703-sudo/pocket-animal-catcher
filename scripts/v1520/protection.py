"""Read-only Stage 5.2 protection audit. Only reports/protection.{md,json} are written."""
import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
REVIEW = Path(sys.argv[1] if len(sys.argv) > 1 else 'D:/AnimalCatcher/v120-stage5.2-review').resolve()
ROOT = REVIEW.parent
BASE = 'dd54706f601ade306476dc9664d21ffb5f367853'
STABLE = '62bc7a249acd309f53a739cc5adc490fd402ef33'
TAG = '093794a8b6f89369469565fcbaf3d484c7c9de10'
PREFERENCES = 'project.private.config.json'


def check(ok, label):
    if not ok:
        raise ValueError(f'Protection check failed: {label}')


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def git(*cmd, root=REPO):
    return subprocess.check_output(['git', '--no-optional-locks', *cmd], cwd=root).decode('utf-8').strip()


def pinned(path, digest):
    check(sha(path) == digest, path)
    rows = {}
    for line in path.read_text('utf-8-sig').splitlines():
        if line.strip():
            h, name = line.split('  ', 1)
            key = name.replace('\\', '/')
            check(key not in rows, key)
            rows[key] = h.lower()
    return rows


def subset(rows, prefix):
    return {k[len(prefix):]: h for k, h in rows.items() if k.startswith(prefix)}


def inventory(path, rows, ignore=()):
    actual = {p.relative_to(path).as_posix() for p in path.rglob('*') if p.is_file()}
    difference = (actual ^ set(rows)) - set(ignore)
    check(not difference, (path, sorted(difference)[:10]))


def verify(path, rows):
    for name, h in rows.items():
        check(sha(path / name) == h, path / name)


def stable_release():
    tree = next(line for line in git('worktree', 'list', '--porcelain').split('\n\n')
                if 'branch refs/heads/release/v1.1.0' in line.splitlines())
    stable = Path(tree.splitlines()[0].removeprefix('worktree '))
    check(git('rev-parse', 'HEAD', root=stable) == STABLE, 'release/v1.1.0')
    check(not git('status', '--porcelain=v1', '--untracked-files=normal', root=stable), 'stable workspace')
    check(git('rev-parse', 'refs/tags/v1.1.0') == TAG, 'v1.1.0 tag object')
    check(git('rev-parse', 'refs/tags/v1.1.0^{}') == STABLE, 'v1.1.0 target')
    for tree in ['packages', 'wechat-minigame/art/rc2']:
        check(git('rev-parse', STABLE + ':' + tree) == git('rev-parse', BASE + ':' + tree), tree)

    digest = 'faf1de47974d574e25161638cfc0f9220ccf4467463f1a5b7baef71219ca6776'
    backup = ROOT / 'v120-stage5.1-backup'
    rows = pinned(ROOT / 'v120-stage5.1-review/reports/backup.sha256', digest)
    copies = {k: h for k, h in rows.items() if k.startswith(('v110-release/', 'pocket-animal-catcher-v1.1.0-release.zip'))}
    upload = subset(copies, 'v110-release/wechat-upload/')
    check((len(rows), len(copies), len(upload)) == (373, 371, 320), 'stable file counts')
    for parent in [backup, ROOT]:
        inventory(parent / 'v110-release', subset(rows, 'v110-release/'), ['wechat-upload/' + PREFERENCES])
    verify(backup, rows)
    verify(ROOT, copies)
    return dict(branch='release/v1.1.0', clean=True, commit=STABLE, tag='v1.1.0', tagObject=TAG,
                backupManifest=digest, backupEntries=len(rows), originalFilesVerified=len(copies),
                wechatUploadFiles=len(upload), zipSha256=copies['pocket-animal-catcher-v1.1.0-release.zip'])


def protected_modules():
    # Restrict the comparison to shared rules, previous content and non-presentation code.
    scopes = ['packages', 'game', 'scripts/v1510', 'campaign/v120-stage51']
    scopes += ['wechat-minigame/' + s for s in (
        'content templates ranking-open-data art/rc2 art/ranking art/game-club-home.png '
        'ad-config.mjs production-ads.mjs ad-units.production.json ranking-release.json '
        'packed-level.mjs packed-level.d.mts rc2-assets.mjs').split()]
    scopes += ['wechat-minigame/src/' + s + '.ts' for s in (
        'content-save content operations-save operations-session save-digest stage51-review '
        'friend-ranking friend-ranking-page ranking-probe ranking-share ranking-view rewarded-ads '
        'game-club session platform').split()]
    git('merge-base', '--is-ancestor', BASE, 'HEAD')
    for query in [('diff', '--cached', '--name-only', BASE), ('diff', '--name-only', BASE),
                  ('ls-files', '--others', '--exclude-standard')]:
        changed = git(*query, '--', *scopes)
        check(not changed, changed)
    rows = git('ls-tree', '-rz', BASE, '--', *scopes).rstrip('\0').split('\0')
    counts = dict.fromkeys(scopes, 0)
    for row in rows:
        entry, path = row.split('\t', 1)
        actual = (REPO / path).read_bytes()
        blob = hashlib.sha1(f'blob {len(actual)}\0'.encode('ascii') + actual).hexdigest()
        check(entry.split()[2] == blob, path)
        scope = next(k for k in scopes if k == path or path.startswith(k + '/'))
        counts[scope] += 1
    check(all(counts.values()), 'missing module')
    trees = {p: git('rev-parse', BASE + ':' + p) for p in
             ['packages', 'game', 'campaign/v120-stage51', 'wechat-minigame/art/rc2']}
    return dict(base=BASE, protectedFiles=len(rows), counts=counts, gitTrees=trees)


def frozen_inputs():
    results = []
    for name, count, digest in [
        ('animal-catcher-210-v1.2.0-final', 2202, '86c59a8a6cdeae1bcab25a16bb9303d4487d7af2815314944bd7d3bd25518b31'),
        ('animal-catcher-210-art-v1.2.0-final', 646, '9bcd31fc19baa5f271ecedaa4c8ff654a3d76735a2f7300729d0e1aac9b1c663')
    ]:
        path = ROOT / name
        rows = pinned(path / 'SHA256SUMS.txt', digest)
        check(len(rows) == count, name)
        inventory(path, rows, ['SHA256SUMS.txt'])
        verify(path, rows)
        results.append(dict(name=name, files=len(rows), sha256=digest))
    return results


def previous_reviews():
    results = []
    for name, folder, digest in [
        ('v120-stage5.1-review', 'wechat-local', '767229d21a2774196c728f4e737c6430badeec91ac05ee27d93fd2349b05c092'),
        ('v120-stage5.1-r1', 'wechat-review', '569a9aedc3b79427f83a7812beb26445e74b03acb64e6d812b5463e99e645605')
    ]:
        path = ROOT / name
        rows = subset(pinned(path / 'SHA256SUMS.txt', digest), folder + '/')
        rows.pop(PREFERENCES, None)
        check(len(rows) == 317, folder)
        inventory(path / folder, rows, [PREFERENCES])
        verify(path / folder, rows)
        results.append(dict(directory=name + '/' + folder, files=len(rows), manifestSha256=digest,
                            gameJsSha256=rows['game.js']))
    return results


def rc2_textures(previous):
    project = REPO / 'wechat-minigame'
    rc2 = project / 'art/rc2'
    source = json.loads((rc2 / 'files.json').read_text('utf-8'))
    check(len(source) == 36, 'RC2 texture count')
    verify(rc2, {row['file']: row['sha256'] for row in source})
    shipped = {row['output'] + '.bin': row['sha256'] for row in source if row['output'] != 'assets/rc2/club.webp'}
    check(len(shipped) == 35, 'RC2 runtime count')
    shipped['assets/ui/game-club-home.png'] = sha(project / 'art/game-club-home.png')
    paths = [ROOT / 'v110-release/wechat-upload', *(ROOT / r['directory'] for r in previous),
             project / 'dist-stage52', REVIEW / 'wechat-review']
    for path in paths:
        inventory(path / 'assets/rc2', subset(shipped, 'assets/rc2/'))
        verify(path, shipped)
    return dict(sourceTextures=len(source), shippedTextures=len(shipped)-1, nativeClubPng=True,
                copies=len(paths), sourceManifestSha256=sha(rc2 / 'files.json'), packagedSha256=shipped)


def main():
    protected = protected_modules()
    stable = stable_release()
    frozen = frozen_inputs()
    previous = previous_reviews()
    rc2 = rc2_textures(previous)
    results = dict(verifiedAt=datetime.now(timezone.utc).isoformat(), protected=protected, stable=stable,
                   verifiedSources=frozen, previous=previous, ignoredWeChatPreference=PREFERENCES, rc2=rc2)
    text = f"""# Stage 5.2 冻结输入和交付版本保护

**检查通过。** 对照 Stage 5.1 提交 {BASE}，逐文件核对 {protected['protectedFiles']} 份受保护源码和数据。检查只涉及本地文件。Stage 5.2 新的界面、构建入口及运行脚本不在这次源码比对范围内。

## 冻结基线和旧版验收目录

| 目录 | 实际核对文件数 | SHA-256 清单摘要 |
|---|---:|---|
"""
    for row in frozen:
        text += f"| {row['name']} | {row['files']:,} | {row['sha256']} |\n"
    for row in previous:
        text += f"| {row['directory']} | {row['files']:,} | {row['manifestSha256']} |\n"
    text += f"""
两套冻结目录均核对清单本身、所有登记文件和文件集合。两个旧版验收包各自核对交付清单中的微信目录，包含 game.js 和 project.config.json。微信目录只忽略开发者工具本机偏好文件 {PREFERENCES}。

## 代码、贴图和稳定发布版

- 比对范围包括 packages、game、Stage 5.1 的 422 份目录和关卡文件、原接入脚本、存档、会话、排名、广告配置、微信模板及 RC2 素材。逐项检查暂存区、工作区和新增文件，并将受保护文件的实际字节与 Git 对象核对。packages 子树与 V1.1.0 一致，编号为 {protected['gitTrees']['packages']}。
- RC2 素材子树与稳定版一致。核对 36 张原始贴图的 SHA-256，并在 V1.1.0 上传目录、两个旧验收目录、Stage 5.2 构建目录和验收目录中逐一核对 35 张运行贴图及游戏圈原生 PNG。五座旧浮岛保持原始字节。
- 稳定分支 release/v1.1.0 工作区干净，提交为 {STABLE}。注释标签 v1.1.0 的对象 {TAG} 仍指向该提交。
- 按原备份清单核验 {stable['backupEntries']} 份备份文件及 {stable['originalFilesVerified']} 份发布原件，其中包含原微信上传目录 {stable['wechatUploadFiles']} 份文件。原发布 ZIP 的 SHA-256 为 {stable['zipSha256']}。

[查看保护清单和运行贴图摘要](protection.json)
"""
    reports = REVIEW / 'reports'
    reports.mkdir(exist_ok=True)
    (reports / 'protection.json').write_text(json.dumps(results, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    (reports / 'protection.md').write_text(text, encoding='utf-8')
    print(f"Verified {protected['protectedFiles']} protected files, {stable['backupEntries']} backups, "
          f"{stable['originalFilesVerified']} release files, {sum(r['files'] for r in frozen)} frozen assets, "
          f"{sum(r['files'] for r in previous)} prior WeChat files and {rc2['sourceTextures']} RC2 textures.")


if __name__ == '__main__':
    main()
