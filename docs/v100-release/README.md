# 口袋动物捕捉 V1.0.0 正式构建

策划已验收 `v1.0.0-rc.1`（`a89b886`）。本次在独立分支 `release/v1.0.0` 重新构建，正式标签为 `v1.0.0`。微信运行代码、关卡、动物素材、音频、广告位与已验收版本一致。正式网页版的显示版本也已更新为 1.0.0。对外审核和上架等待账号侧材料与策划授权。

## 交付和导入

从完整 ZIP 解压后，在微信开发者工具选择「导入项目 → 小游戏」，指向 `wechat-minigame/dist`。独立生产 ZIP 在 `release/pocket-animal-catcher-v1.0.0-wechat-production.zip`；把它解压到空目录后也可直接导入。开发电脑上的正式上传目录为 `C:\Users\10651\.codex\worktrees\v100-release\pocket-animal-catcher\wechat-minigame\dist`。导入目录包含正式 AppID、主包及十个图鉴分包。

- [正式版本更新说明](更新说明.md)
- [最终测试报告和剩余上线条件](最终测试报告.md)
- [广告位、真机记录](platform/真机与正式广告配置.md) · [上线合规检查](platform/平台合规与上线条件.md)
- [微信审核、发布、紧急修复与回滚操作](platform/微信审核发布与回滚操作.md)
- [生产目录逐文件 SHA-256](production-sha256.json) · [RC 完整备份与版本比较](release-comparison.json)

## 复现正式构建

使用项目锁文件以及 Node.js 22.12 或更高版本（本次为 24.22.0），在工程根目录依次运行 `npm ci`、`npm run build:wechat`、`npm run verify:wechat`。在干净的 Git 检出中，先将所属小游戏的正式 AppID 写入 `wechat-minigame/appid.local.txt`。已包含交付构建的目录可以沿用现有正式 `project.config.json`。网页版的独立构建命令为 `npm run build:player`。

`release/manifest.json` 记录正式提交、标签、基线、内嵌生产 ZIP 和 Git 备份的 SHA-256。`release/git-history.txt` 是提交记录。`release/source-history.bundle` 包含正式分支的完整祖先和 RC、正式两个带注释标签；若需可提交的开发检出，在解压目录运行 `git clone -b release/v1.0.0 release/source-history.bundle checkout`，再运行 `git -C checkout tag --list "v1.0.0*"`。完整 ZIP 同目录的 `.sha256` 文件可与 `Get-FileHash -Algorithm SHA256` 的结果核对。
