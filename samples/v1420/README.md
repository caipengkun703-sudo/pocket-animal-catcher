# V1.2.0 Stage4.2 独立图鉴

工作目录为 D:/AnimalCatcher/v120-stage4.2-work，交付目录为 D:/AnimalCatcher/v120-stage4.2-review。冻结包和 Stage4.1 目录只读。预览本身只依赖交付包，无服务器、在线请求或游戏存档。

在仓库根目录依次运行下列命令。需要已安装的 Node、playwright-core、Chrome、Python 3 与 Pillow。只对本次制作目录和新建的验收输出目录操作。原件位于工作目录 masters 下，以全局关号命名，对应 PNG 及 UTF-8 的 txt 提示词文件。带字母后缀的备选稿不进入交付目录。

```powershell
node samples/v1420/init.mjs
python -B -X utf8 samples/v1420/audit/audit.py baseline
node samples/v1420/render.mjs
node samples/v1420/proof.mjs
python -B -X utf8 samples/v1420/audit/audit.py full
node samples/v1420/ui/build.mjs
node samples/v1420/cover.mjs
node samples/v1420/boards/build.mjs
node samples/v1420/ui/check.mjs
python -B -X utf8 samples/v1420/package.py
```

init.mjs 对照冻结 CSV 和旧版 manifest，复制经确认的文件。render.mjs 复用 Stage4.1 同比例排版方式，按可见区域长边 488 像素居中放置，采用旧版边缘量化约定，原画及剪影共用同一张透明度数据。proof.mjs 输出本地审图联系表。full 模式逐张校验并建立索引。最终打包脚本要求源码工作区干净，会复查所有摘要、视图映射、链接和解压结果。它拒绝覆盖同名交付 ZIP。
