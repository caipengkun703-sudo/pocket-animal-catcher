# Stage4.2 离线图鉴

独立静态页面沿用 Stage4.1 的三列卡片和浮岛。构建脚本核对冻结索引、76 种制作清单、上一版资源索引与卡片文案。只在本轮数据文件中更新展示状态，不写入历史文件。captions.txt 中的新增文案按关号和名称核对，供离线预览使用。

在仓库根目录执行。默认数据目录为 D:/AnimalCatcher。构建命令读取 v120-stage4.1-review 和 animal-catcher-210-v1.2.0-final，将页面写入 v120-stage4.2-review。完整校验需先备齐 210 张原画、210 张剪影、210 张原生像素画和两张浮岛。使用本地 Chrome 和已安装的 playwright-core。可用环境变量 CHROME 指定浏览器可执行文件。

```powershell
node samples/v1420/ui/build.mjs
node samples/v1420/ui/check.mjs
```

完整检查覆盖浏览器模拟视口、卡片与详情图片加载、原生像素展示、分类及排序、待验收入口、上组与下组、搜索和存储隔离。通过后写入 reports/ui-check.json、reports/ui-check.md 和 previews/。仅预检布局时可使用 --partial，该选项允许暂缺本轮待制作图，跳过其解码，禁止输出报告与截图。不得用预检结果代替全量检查。

直接打开交付目录的 index.html 即可预览。URL 可追加 ?animal=181 或 ?animal=181&view=pixel。支持 hd、shadow、pixel。默认全部解锁，演示进度为 126 / 210。设置进度及单张卡片的模拟解锁状态仅在内存中生效。待验收卡片可用上一组、下一组及键盘左右键按类内顺序切换，切换时保持原画、剪影或像素画视图。
