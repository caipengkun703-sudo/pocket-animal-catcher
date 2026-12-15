# Stage4.3 合成存档与图鉴解锁

此目录中的命令仅写入独立交付目录的 app/collection.js、app/fixtures.js 与 reports/saves.*。生产代码、内容基线和美术基线均为只读输入。默认数据根目录为 D:/AnimalCatcher。

在本仓库根目录执行。使用仓库已有的 Node 和 esbuild，无需联网。

```powershell
node samples/v1430/saves/build.mjs
node samples/v1430/saves/check.mjs
```

- collection.js 按稳定 ID 读取内存对象，返回独立的 Set。只认当前图鉴存在的动物，排除未知 ID 与重复项。unlock 方法只返回模拟增加一只动物后的新集合，不会写回传入对象。
- fixtures.js 只供 QA 入口使用。读取旧正式关卡目录与冻结注册表，构造 9 份合成输入，包括两份故意损坏的异常样本。不能接入正式玩家入口。
- check.mjs 使用最终美术索引做顺序与身份验证，在内存中加载旧生产存档读取器、复验重复通关函数，生成 reports/saves.md 与 reports/saves.json。测试不会访问个人存档。
