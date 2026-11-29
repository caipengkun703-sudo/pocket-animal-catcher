# 百关挑战运行与内容制作

游戏需要支持 IndexedDB 和 Web Crypto 的浏览器。使用 localhost 或 HTTPS。从仓库根目录执行以下命令，本地地址见终端输出。

```sh
npm ci
npm run dev
```

首页进入 `/game/?campaign=expert100`。百关版首次打开时会校验发布包的 SHA-256、全部图鉴资源和启用关卡的真实五槽证明，再通过原有运营存储事务安装内容。此目录与玩家记录、体力和库存使用独立的 IndexedDB 实例。日常游玩沿用正式关卡顺序解锁、动物收藏和运营规则。浏览器、设备、端口各自保存。原编辑器入口为 `/editor/`，原有本地运营目录为 `/game/`，历史玩法为 `/game/?history=1`。

交付 ZIP 自带构建好的 dist。在项目根目录运行以下命令也可直接试玩，随后打开 http://127.0.0.1:5212/ 。

```sh
python -m http.server 5212 --bind 127.0.0.1 --directory dist
```

## 内容文件

| 文件或目录 | 用途 |
|---|---|
| campaign/expert100/levels/001.json 至 100.json | 严格正式协议，每关一个独立文件 |
| campaign/expert100/art | 源图路径、PNG 哈希、图鉴编号、原生颜色与行优先矩阵 |
| campaign/expert100/reports | 每关通关列序列、五槽证明、分支状态、分项评分、动态绑定事件、种子及筛选记录 |
| campaign/expert100/management.json | 100 关编号、稳定 ID、动物映射和验收指标 |
| campaign/expert100/not-met.json | 全部未达标项，逐关列出 |
| campaign/expert100/order.json | 正式编号到生产设计编号的冻结映射 |
| public/expert100/release.json | 原版编辑器可导入的完整本地发布包，含图鉴原图与剪影 |
| docs/expert100/REPORT.md | 量化结果、十个阶段挑战、浏览器截图及逐关数据 |
| docs/expert100/logs | 基线、首轮试制、优化、回归、测试及构建记录 |

一级目录中的 index.html 是游戏入口。已有百关存档会继续读取原已安装版本。策划要调整本地运营目录，可在编辑器的正式关卡管理中导入发布包、审核后发布。百关游戏入口与编辑器本地发布目标各自独立。后续替换已发行的百关内容应按已有正式目录版本机制迁移，保留动物及关卡稳定 ID。

## 制作与复测

推荐 Node 22.12 以上。交付环境为 Windows、Node 24、Chrome 158。以下命令使用原版分析器、评分公式、策略和游戏引擎。运行生产工具会在本地生成 .expert-work 检查点，建议在独立工作副本执行。

```sh
node scripts/expert/reproduce.mjs
npm run content:verify
npm test
npm run build
npm run preview -- --port 5212 --strictPort
```

生产构建的浏览器验收另开一个终端。以下示例使用 PowerShell。

```powershell
$env:GAME_URL='http://127.0.0.1:5212/game/'
npm run content:browser
node scripts/expert/report.mjs
```

- 初次生产先运行七个代表关，然后按十关一批执行。可用 `npm run content:generate -- --only=1,4,10,30,50,75,100` 单独试制。默认总种子为 20261130，默认最终每关每策略 1,000 局。可用 `--seed=整数`、`--rounds=轮数`、`--jobs=并发数`、`--runs=局数` 调整制作预算。正式验证要求每种策略 1,000 局。
- 生产与优化均校验已有报告的关卡指纹后续跑。求解返回搜索预算耗尽、已证明无解或未能合法构造时，该尝试不进入导出候选。入选候选必须通过严格协议、逐色容量校验、五槽求解及回放。逐关报告保存尝试列表，方便追踪某个种子。
- `--only` 选择设计编号；`--level` 读取冻结映射后选择正式编号。例：`npm run content:generate -- --level=74 --improve=5 --rounds=10`，再运行 `npm run content:sequence -- --only=74` 和 `npm run content:verify`。需先恢复该设计的初始检查点。对单关执行 `--force` 可重跑指定制作步骤。保持顺序时无需重新规划其他关卡。
- 尾关候选评估用 `npm run content:finale`。普通 `content:sequence` 保留冻结顺序；首次创建全新内容版次时可显式传入 `--arrange-new-edition` 重新排章。重新编排后会对正式编号重新求解并生成新指纹。
- 原有基础规则的评分评级与内部章节名称分别存储。关卡管理表的 releaseSlotsWinRate 对应优先最少剩余占槽，removePixelsWinRate 对应优先消除最多像素。报告中的“贪心／启发式”指这两种同一步局面评估策略。资格筛选种子与正式顺序复测种子均可在报告中找到。

## 修改范围

新增内容和制作工具集中在 campaign/expert100、public/expert100、scripts/expert、tests/expert-content.test.mjs、docs/expert100。新增 game/expert-content.mjs 负责选择和初始化内容包；game/campaign.mjs 与 game/economy-ui.mjs 把同一百关存储实例传给正式收藏和运营模块。index.html 提供百关启动入口，package.json 增加制作与验收命令。共享引擎、协议、分析评分、吸附动画实现和受保护历史关卡使用基线代码。ZIP 中 git-history/changed-files.txt 附完整改动清单。
