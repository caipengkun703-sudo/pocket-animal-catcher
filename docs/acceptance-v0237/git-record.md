# Git及交付记录

本工程从V0.23.6仓库克隆并增量修改，没有重新初始化或覆盖历史。原V0.23.6工程和正式ZIP保留。

|提交|内容|
|---|---|
|cffc42df3d9311a97743352205c5ebbc805d4c42|V0.23.6正式基线|
|9357c94|V0.23.7前置386项复测、39文件保护检查、待批准救援方案历史记录|
|77527945b4009b7a894780170b6b5c0785e60adc|本版六模块、已批准救援扩展、490项测试和实际浏览器验收资产|

随后文档/打包记录提交包含本文件。准确交付HEAD及全部提交记录由打包阶段生成到 `git-history/HEAD.txt` 和 `git-history/commits.txt`，避免文件自引用自身提交哈希。完整仓库历史在 `git-history/repository.bundle`，已执行 `git bundle verify`。

ZIP不包含本机node_modules或.git工作目录；保留可运行源码、锁文件、生产dist、历史验收资产和完整bundle。需要恢复Git仓库时，在解压目录执行：

```powershell
git clone .\git-history\repository.bundle ..\animal-catcher-v0237-restored
cd ..\animal-catcher-v0237-restored
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

直接使用解压工程则按README执行npm ci和npm run dev。整个交付文件的SHA-256见根目录 `MANIFEST.sha256`；ZIP校验报告和ZIP自身SHA-256位于交付ZIP旁。核心保护边界详见 `core-changes.md`。默认正式运营列表为空；验收用临时关卡不会自动发布。
