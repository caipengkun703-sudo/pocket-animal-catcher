# Stage5.3-R1 好友排行榜复验

在交付包根目录保留 replay-fixtures、reports、wechat-review 和 rank-lab，在 source 下使用 Node.js 24 和 npm ci 准备依赖。只在本地写入测试文件，不上传。需要保留原始证据时先复制交付包，在副本上复跑。

```text
node --test tests/wechat-*rank*.test.mjs
node scripts/v1531/evidence.mjs ..
node scripts/v1531/lab.mjs ../rank-lab
npm test
npm run test:wechat
```

- evidence.mjs 校验前版脚本指纹，读取前版复现报告中的 12 个场景，将真实开放域代码及其 ES2018 压缩结果分别送入隔离 VM。原始旧端代码仅来自同级 replay-fixtures。内存托管表按到达次序覆盖指定键，独立观察端的程序会从渲染文本提取分数。旧版不可见及越界反例与通过场景分开输出。此处不访问微信账号。
- checks.mjs 从实际提交批次提取键，穷举低分覆盖，不把组合检查次数写成联网请求数。expected.mjs 只为断言提供独立的键名期望。常规重放运行几秒，实际速度取决于电脑。
- lab.mjs 用交付版开放域源文件生成独立的本机模拟工程。模拟时只允许画布、窗口尺寸、胶囊和触控接口。小游戏工程内的 README 说明交互步骤。
- protect.py 是原研发机的跨版本档案核验工具。需要本地 Git 仓库、原始冻结目录、Stage5.2/5.3 完整备份、V1.1.0 发布目录与隔离构建。运行 python -B scripts/v1531/protect.py --rerun 可复演旧时序及内容审计。scripts/v1530/rank/evidence.mjs 保留历史断言，复现它须在 Stage5.3 原始源码快照上执行。日常验证新协议用本目录 evidence.mjs。

## 变更界限

运行代码仅调整 wechat-minigame/ranking-open-data/index.js。新版按 210 目录启用独立保护记录。125 目录仍读写旧字段，主域本地偏好、权限和消息通道不变。使用新代码读两个历史键和保护键，写入只取本机真实成绩。同分不重复写；同一分数遗留未保护或字段缺失时，仅持有该成绩的客户端补齐。版本回退不删保护数据。

原 Stage5.1 与 Stage5.3 测试的旧键整表断言及延迟回写预期已随协议改为校验完整读键集合、实际写入键、无旧键覆盖、授权重试、无轮询及无重复提交。原先的 59 项排行榜用例也在未改动的历史工程复跑。新增 10 项回归覆盖读写隔离、组合覆盖、错键、用户拒绝、超时及排行。原有游戏和广告测试均未修改。
