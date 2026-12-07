"""Build the release index from the results of the four batches and final regressions."""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / 'docs/v0300-stage2'


def read(path):
    return json.loads((DOCS / path).read_bytes())


def tested(log):
    text = (DOCS / 'audit' / log).read_text(encoding='utf-8-sig')
    # Node prints Unicode summary markers on local builds and '#' under TAP.
    def line(label):
        found = re.findall(r'^.*?\b' + label + r'\s+(\d+)\s*$', text, re.MULTILINE)
        return int(found[-1])
    assert line('fail') == line('skipped') == 0
    return line('pass')


def main():
    diff = read('difficulty/summary.json')
    initial = read('audit/baseline-levels.json')
    final = read('audit/final-levels.json')
    art = read('audit/inventory-art.json')
    save = read('audit/final-save.json')
    case = read('browser/web-editor.json')
    browser = read('integration/browser-release.json')
    touch = [read(f'touch/{n}/report.json') for n in (101, 108, 125)]
    bill = read('release/wechat-preview-info.json')['size']['total']
    full = tested('final-suite.log')
    wx = tested('final-wechat-tests.log')
    assert full >= 1181 and wx >= 152
    assert initial['proofsPassed'] == 105 and final['proofsPassed'] == final['capacityPass'] == 125
    assert len(final['rows']) == art['decodedArtSets'] == art['uniqueIds'] == 125
    assert len(art['categories']) == 5 and set(art['categories'].values()) == {25}
    assert len(case['native']) == len(case['game']) == 25 and not any(v['rgbaDifferences'] for v in case['native'])
    assert diff['completedGames'] == 160000 and len(diff['rows']) == 20
    assert browser['passed'] and all(item['passed'] for item in touch)
    assert save['completed'] == save['collected'] == 125 and save['entireSaveSurvivesSecondRestart']
    assert all(read(f'difficulty/batches/batch-{i}.json')['passed'] for i in range(1, 5))
    assert (DOCS / 'release/包体报告.md').is_file()
    marks = [
        ('20 种新动物', '通过', '每种含独立立绘、剪影、六色棋盘、简介和元数据。', 'art/README.md'),
        ('动物园物种查重', '通过', '已批准的 25 种与原目录按名称、物种、ID 及图像比对。', 'art/物种查重.json'),
        ('125 个正式关卡', '通过', '正式序号连续，稳定关卡 ID 唯一，试玩关独立。', 'release/125-levels.json'),
        ('125 幅卡通立绘', '通过', '微信和网页发行文件均与源图比对。', 'audit/packaged-content.json'),
        ('125 幅剪影', '通过', '逐像素核对对应立绘的透明通道。', 'audit/inventory-art.json'),
        ('五类图鉴', '通过', '每类 25 种。动物园可单独统计和领取既有收集奖励。', 'audit/final-save.json'),
        ('五个已验收样例', '通过', '逐字节核对原关卡文件，逐项比对玩法数据、绑定及通关证明。', 'audit/locked-inputs.json'),
        ('原 100 关指纹', '通过', '全部与 Stage1 隔离检出的原版 SHA-256 及证明指纹一致。', 'audit/final-levels.json'),
        ('新增 20 关容量', '通过', '逐一统计六种像素数量，与队列该色球容量逐色相等。', 'audit/final-levels.json'),
        ('125 关绑定', '通过', '验证配对、可见斜向激活、双球成对选取、仅余单槽时拦截。', 'audit/final-levels.json'),
        ('125 条通关证明', '通过', '五槽，无道具、无广告、无救援；引擎重放至胜利。', 'audit/final-levels.json'),
        ('新增关难度接近样例', '待策划体验验收', f'四批策略与压力均已测。实际 V1 在名义档位 ±3 分内为 {diff["closeScore"]}/20；各关相对样例偏差逐项列出。', 'difficulty/README.md'),
        ('难度编排', '通过', '20 关按 3 / 5 / 6 / 4 / 2 分入五档，25 个正式位置逐关符合指定顺序。', 'difficulty/difficulty-curve.csv'),
        ('独立策略模拟', '通过', '每关四种策略，各用两组种子各跑 1,000 局，共 160,000 局。', 'difficulty/summary.json'),
        ('矩形画布', '通过', '25 张动物园原生图在编辑器导入差异为零；浏览器记录棋盘格数、像素宽高和选择区底部坐标。', 'browser/web-editor.json'),
        ('吸附起点与终点', '通过', '沿证明检查动物园所有捕捉像素的原画布位置、目标球和重复消除。', 'audit/final-levels.json'),
        ('多球并行吸附', '通过', '正式微信脚本在离线 Canvas 环境中记录不同颜色同帧飞行。', 'touch/108/report.json'),
        ('捕捉槽满载', '通过', '运行满槽、双球、动画退场后放行等原有专项回归。', 'audit/core-feature-suite.log'),
        ('体力及四种道具', '通过', '重放历史库存和体力状态，复验道具、保护和结算。', 'audit/core-feature-suite.log'),
        ('原广告适配', '回归通过', '执行现有适配、提前关闭及重复回调测试。真实广告投放沿用既有配置。', 'audit/final-wechat-tests.log'),
        ('旧存档', '通过', '用原版生成真实结构的关中与胜利存档，复验关卡、收藏、体力、库存、音频开关、试玩状态及二次重启。', 'audit/final-save.json'),
        ('首页及图鉴总数', '通过', '网页及微信首页读取正式目录和既有收藏，微信结算以本分类实际数量计算。', 'integration/browser-release.json'),
        ('第 100 关衔接到 101', '通过', '从完成原 100 关的存档打开第 101 关，完成后继续下一关。', 'touch/101/report.json'),
        ('第 125 关最终结算', '通过', '实际触摸操作触发最终完成提示，收藏达 125。重复挑战仍保留首次捕捉记录。', 'touch/125/report.json'),
        ('微信包体', '通过', f'正式预览回执共 {bill:,} 字节，按主包及分包核对。', 'release/包体报告.md'),
        ('微信开发者工具', '通过', '使用原 AppID 取得正常解锁正式包及策划直达包的实际编译预览回执。', 'release/wechat-preview-info.json'),
        ('iOS、安卓实体手机', 'iPhone 两关通过，安卓待验', '策划在 iPhone 实际试玩第 110、120 关，反馈正常。具体机型及手机帧率未提供。', 'platform/真机试玩.md'),
        ('网页及编辑器', '通过', '在 Chrome 实际打开编译后的玩家端和编辑器，验证素材库、正式目录及原生导入。', 'integration/browser-release.json'),
        ('原有自动化', '通过', f'原基线 1,181 项；最终全套 {full:,} 项、微信专项 {wx} 项均通过。两套测试有重叠。', 'audit/final-suite.log'),
        ('矩形与 125 关专项', '通过', '实际执行目录、球容量、存档衔接、编辑器及矩形原生画布专项。', 'browser/web-editor.json')
    ]
    assert len(marks) == 30
    rows = ['# 30 项验收结果', '', '| 项 | 验收对象 | 状态 | 实测记录 |', '|---:|---|---|---|']
    for i, (name, status, detail, path) in enumerate(marks, 1):
        assert (DOCS / path).exists(), path
        rows.append(f'| {i} | {name} | {status} | {detail} [记录]({path}) |')
    (DOCS / '30项验收结果.md').write_bytes(('\n'.join(rows) + '\n').encode('utf8'))


if __name__ == '__main__':
    main()
