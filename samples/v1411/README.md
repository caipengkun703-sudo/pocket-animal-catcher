# Stage4.1 离线图鉴复核

本目录只读 Stage3.4 冻结目录、旧 Stage4.1 ZIP、旧解压目录与 V1.1.0 保护记录。默认数据根目录为 D:/AnimalCatcher。输出 v120-stage4.1-review。须使用 Python 3.9 以上版本、Pillow、项目已安装的 playwright-core、Chrome 及 Node。基于样例来源归档与基线指纹，使用干净的内容扩展分支，在仓库根目录执行以下命令。仅在目标交付尚不存在的独立输出目录重建。

```powershell
python -X utf8 samples/v1411/restore.py D:/AnimalCatcher/v120-stage4.1-review
python -X utf8 samples/v1411/build.py
node samples/v1411/check.mjs
node samples/v1411/shots.mjs
python -B -X utf8 samples/v1411/package.py
```

打包前检查工作区、稳定版与冻结包。不会替换同名压缩包。解压后的 index.html、review.html 和 previews/index.html 均可本地浏览。本次仅用于人工验收。
