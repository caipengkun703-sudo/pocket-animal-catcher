"""Summarize measured packaged bytes and both signed WeChat preview receipts."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / 'docs/v0300-stage2'
DIST = ROOT / 'wechat-minigame/dist'


def load(path):
    return json.loads(path.read_bytes())


def human(value):
    return f'{value:,} B（{value / 2**20:.2f} MiB）'


def main():
    release = DOCS / 'release'
    full = load(release / 'wechat-preview-info.json')['size']
    review = load(release / 'zoo-review-info.json')['size']
    audit = load(DOCS / 'audit/packaged-content.json')
    sizes = audit['wechatGroupsBytes']
    baseline = load(DOCS / 'audit/baseline-wechat.json')
    invoice = {p['name'].strip('/'): p['size'] for p in full['packages']}
    assert set(invoice) == set(sizes) | {'TOTAL'}
    assert invoice['TOTAL'] == full['total'] == sum(invoice[s] for s in sizes)
    assert invoice['main'] <= 4 * 2**20 and full['total'] <= 30 * 2**20
    stages = load(release / '125-levels.json')
    # The compact data is nested in the compiled JS. Measure its UTF-8 serialization separately.
    runtime = load(ROOT / 'wechat-minigame/generated/runtime-campaign.json')
    assert len(runtime) == 125
    def size(rows):
        return len(json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode('utf8'))
    native = []
    for entry in stages[100:]:
        aid = entry['animalId']
        root = ROOT / 'assets/zoo-stage2' / aid
        if root.exists():
            native.append(root / 'level.png')
    assert len(native) == 20
    notes = ['# 正式微信包与分包体积', '',
             f'微信开发者工具反馈正式包总量 {human(full["total"])}，主包 {human(invoice["main"])}。'
             f'总量距 30 MiB 上限还有 {human(30 * 2**20 - full["total"])}。'
             f'动物园直达试玩包回执为 {human(review["total"])}。', '',
             '| 分组 | 原正式 100 关本地文件 | 本版 125 关本地文件 | 本版微信预览回执 |',
             '|---|---:|---:|---:|']
    for name in sorted(sizes, key=lambda item: (item != 'main', item)):
        old = baseline['beforeGroupsBytes'].get(name)
        notes.append(f'| {name} | {human(old) if old is not None else "新增分包"} | {human(sizes[name])} | {human(invoice[name])} |')
    notes.extend([f'| 合计 | {human(baseline["beforeTotalBytes"])} | {human(sum(sizes.values()))} | {human(full["total"])} |',
        '', '## 新增内容与首页加载', '',
        f'- 新增 20 种动物的 40 张立绘、剪影在正式微信包共占 {human(sum((DIST / a["sourcesVerified"][role]["wechatFile"]).stat().st_size for a in audit["levels"] if a["order"] > 100 and (ROOT / "assets/zoo-stage2" / a["animalId"]).exists() for role in ("collection", "silhouette")))}。'
        '新增图鉴分入 gallery09 和 gallery10，按当前需要加载。',
        f'- 125 关紧凑运行数据序列化为 {human(size(runtime))}。其中新增 20 关为 {human(size([row for row in runtime if (ROOT / "assets/zoo-stage2" / row["animalId"]).exists()]))}。这些数据已计入主包 JavaScript。',
        f'- 新增 20 张原生六色关卡 PNG 共 {human(sum(p.stat().st_size for p in native))}。游戏运行时读取棋盘数据，PNG 原件供素材库和编辑器使用。',
        f'- 主包启动脚本 {human((DIST / "game.js").stat().st_size)}，音频 {human(sum(p.stat().st_size for p in (DIST / "assets/audio").glob("*") if p.is_file()))}，首页 UI 图片 {human(sum(p.stat().st_size for p in (DIST / "assets/ui").glob("*") if p.is_file()))}。',
        '- 250 张微信图鉴 PNG 逐像素比对，详见[微信实际图片检查](../integration/packed-pixels.json)。首页首次进入的资源请求及 Windows 浏览器冷启动采样见[同机对照](../audit/startup-comparison.json)。',
        '', '旧版与新版的本地统计包含项目导入配置。微信回执反映实际预览分发的各包大小，采用同一列比较本地体积。'
        '当前小游戏主包上限 4 MiB、全部分包合计上限 30 MiB，均按微信开发者工具回执复核。'
        '[微信分包说明](https://developers.weixin.qq.com/minigame/dev/guide/base-ability/subPackage/useSubPackage.html) · [正式包回执](wechat-preview-info.json) · [策划试玩包回执](zoo-review-info.json)', ''])
    (release / '包体报告.md').write_bytes('\n'.join(notes).encode('utf8'))


if __name__ == '__main__':
    main()
