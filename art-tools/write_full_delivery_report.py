"""Summarize actual completed checks with distinct algorithm/UI coverage."""
from pathlib import Path
from datetime import datetime,timezone
import json,re
PROJECT=Path(__file__).resolve().parent.parent;ROOT=PROJECT/'assets/animal-library'
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
q=read(ROOT/'quality-report.json');tests=read(PROJECT/'art-tools/reports/quality-tests.json')
compat=read(ROOT/'reports/full/import-algorithm-report.json');static=read(ROOT/'reports/preview-static-report.json')
preserve=read(ROOT/'reports/full/preservation.json');sources=read(ROOT/'reports/full/source-provenance.json')
ui=read(ROOT/'reports/browser-batches/verification.json')
negative=read(ROOT/'reports/full/preview-quality-browser.json')
positive=read(ROOT/'reports/full/preview-quality-positive.json')
assert negative['passed'] and positive['passed']
assert q['summary']['passed'] and tests['passed'] and compat['passed']==300 and static['passed'] and preserve['passed']
assert ui['status']=='passed' and sources['actualReferenceImages']==100
regression=[]
for name in ['test','build','verify-protected','verify-levels','verify-manual','verify-bonds','verify-analysis']:
    r=read(ROOT/f'reports/regression/{name}.result.json');assert r['passed'] and r['exitCode']==0;regression.append(r)
stdout=(ROOT/'reports/regression/test.stdout.txt').read_text(encoding='utf8')
game_counts={k:int(re.search(r'ℹ '+k+r' (\d+)',stdout).group(1)) for k in ['tests','pass','fail','cancelled','skipped','todo']}
assert game_counts['tests']==490 and game_counts['pass']==490 and game_counts['skipped']==0
native=[v for a in q['animals'] for name,v in a['variants'].items() if name in ['small','medium','large']]
delta=min(v['minDeltaE00'] for v in native);share=min(c['percentage'] for v in native for c in v['palette'])
now=datetime.now(timezone.utc).isoformat()
summary={'checkedAt':now,'status':'passed','animals':100,'corePngFiles':500,'nativePngFiles':300,'auxiliarySimulationPngFiles':400,
         'quality':q['summary'],'minimumDeltaE00':delta,'minimumColorPercentage':share,'artTests':tests,
         'gameTests':game_counts,'previewChecks':static['summary'],'algorithmImportCases':300,
         'actualBrowserImportCases':{'phase1':24,'phase2':12},'sourceConcepts':100,'preservation':{k:v for k,v in preserve.items() if k!='files'},
         'regressionCommands':regression,'formalLevelsCreated':0,'knownLimits':['Native-size complete-range import only guarantees pixel identity.',
         'CVD simulation does not inherit ordinary-vision delta-E thresholds.','Assistant visual inspection is not a planner sign-off for every animal.']}
(ROOT/'reports/full/summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
(ROOT/'reports/regression/summary.json').write_text(json.dumps({'checkedAt':now,'tests':game_counts,'scripts':regression,'protectedFiles':39,'changedGameFiles':[]},ensure_ascii=False,indent=2),encoding='utf8')
(ROOT/'reports/regression/README.md').write_text('''# 素材任务工程回归

本轮实际重新执行原工程命令，490项测试全过，无跳过，生产构建通过。39个保护文件SHA-256一致；原30关求解、手动第31关59步、A/B/C绑定样例62/60/57步和34份分析报告全部回归通过。

`*.result.json`记录命令、时间、退出码和原始stdout/stderr散列，`*.stdout.txt`保留真实输出。`protected-sha256.json`重新读取39个文件计算散列。这里的关卡回放是共享引擎回归，不把它冒充本阶段新增游戏试玩；本阶段浏览器实测是素材预览和图片导入。

初次阶段报告已存档至`../stage1/regression/`，新旧结果不混称。
''',encoding='utf8')
lines=['# 100种动物素材库 v1交付报告','',f'报告由实际记录生成：{now}。风格授权来自用户“风格可以”，完成剩余92种，四批各23种。','',
       '| 检查项 | 实际结果与证据 |','|---|---|',
       '| 动物身份 | 100个原animalId、名称、类别和图鉴编号一致；四类各25 |',
       '| 核心PNG | 500/500解码、尺寸、透明度、颜色及轮廓检查通过 |',
       '| S/M/L | 300/300满足22/26/28尺寸及300–400、400–500、500–600像素 |',
       f'| 六色及色差 | 所有六色实际使用；最低ΔE00 {delta:.12f}，最低单色占比{share:.4f}% |',
       '| 重复检查 | 原生图无完全相同副本、无同规格重复alpha轮廓 |',
       '| 图鉴/剪影 | 100对512图，alpha完全相同；展示图最近邻放大 |',
       '| 辅助检查 | 400张灰度/三类色觉模拟图，20张分类及模拟总览 |',
       '| 原创参考 | 100个实际生成原图及提示词，100份源文件SHA一致 |',
       f'| 质量专项测试 | {tests["testsRun"]}/{tests["testsRun"]}通过，0失败/0跳过 |',
       f'| 静态预览检查 | {len(static["checks"])}项通过，索引、路径、元数据和脚本一致 |',
       '| 算法导入兼容性 | 300/300通过，真实PNG解码后调用已有转换、草稿、生成器 |',
       '| 实际浏览器导入 | 历史24次+本阶段12次；逐像素及六色容量复核通过 |',
       '| 预览浏览器 | 100总数、四分类25、搜索、S/M/L、不合格筛选和PNG下载通过 |',
       '| 编辑/刷新 | 本阶段小猫S画笔撤销重做；海龟L完整草稿刷新恢复 |',
       '| 工程回归 | 490/490原测试，生产构建、30关、手动/绑定/分析样例通过 |',
       '| 保护检查 | 39文件哈希一致；第一阶段88文件逐字节一致（包含40核心PNG） |',
       '| 游戏修改 | 0个游戏文件变更，0个正式关卡制作或发布 |','',
       '## 证据范围','',
       '浏览器原始记录在`../browser/`和`../browser-batches/`。新增12次覆盖小猫、猫头鹰、非洲象、海龟各S/M/L；画笔/撤销/重做仅新增小猫S，刷新仅新增海龟L。既有8种24次记录和源PNG未变。未声称其余88种完成逐图浏览器上传；它们完成全量算法检查。',
       '', '各批代理均查看了S/M/L动物总览，记录具体辨识点与修复。最终原生图符合数值要求；动物可辨识性和风格采用仍可由策划复核。原生图是独立整数几何设计，不是原始概念机械缩小。','',
       '## 不合格与修复','',
       '当前全库数值不合格清单为空（0错误、0警告）。批次生产中的尺寸、色块占比和辨识性问题已记录在`art-tools/batches/*/fixes.json`。斑马增加清晰躯干纵纹，长腿鸟优化露出的腿段，鲸鲨/白鲨分离头鳍形状，金鱼S采用连续腹鳍改善颜色占比；均重新实测。',
       '', '离线预览历史上只看内嵌metadata，最新质检错误可能未同步。本轮修复为读取质检生成的离线数据；专项用例和浏览器复查另有实际记录。','',
       '## 已知边界','',
       '改变目标尺寸或使用非整数裁剪时，现有Canvas平滑取样可能混色；保真设置为原生尺寸、完整选区、关闭背景去色。建议后续独立评估最近邻选项，本轮不改导入器。色觉模拟的色差不保证达到普通视觉阈值。素材合格不代表关卡可解，仍需策划编排和求解。','',
       '本库不覆盖已有图鉴素材，不发布正式关卡。独立ZIP不含完整游戏及node_modules；离线预览和素材校验可独立运行，算法兼容检查需要原工程。','',
       '隔离副本中故意损坏一张小猫S PNG后，实际浏览器“不合格”筛选精确显示1种及PNG_DECODE错误；正式目录错误/未检测筛选均为0。证据见preview-quality-browser.json和preview-quality-positive.json。损坏副本不在交付素材内。','',
       '浏览器工具只允许HTTP/HTTPS，file://导航在加载前被URL策略拦截，未尝试绕过。实际交互验收通过本地HTTP完成；离线脚本及文件依赖已静态检查，但不声称自动化验证过本地双击打开。详见offline-browser-limit.json。','',
       '最终ZIP的CRC及500张核心图字节检查记录由package_full_library.py实际生成；解压独立复测见standalone-check.json。文件清单与散列见delivery-file-list.csv及根目录SHA256SUMS.txt，ZIP自身散列见同名.sha256.txt侧文件。','',
       '完成本美术素材库后停止，等待策划验收。']
(ROOT/'reports/full/delivery.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
print(json.dumps({'artTests':tests['testsRun'],'gameTests':game_counts['pass'],'corePng':500,'nativeImports':300,'actualUiImports':36,'passed':True}))
