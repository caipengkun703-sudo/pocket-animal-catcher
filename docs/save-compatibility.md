# 存档兼容与迁移

保留全部旧键与格式：

| localStorage 键 | 值 |
| --- | --- |
| animal-catcher-v018-progress | `{"captured":[0,1],"unlocked":3}`，关卡索引从 0 开始 |
| animalCatcherToolsV019 | `{"undo":1,"extra":1,"grab":1,"net":1}`；较旧记录缺 grab/net 时各补 1 |
| captureSound | on / off |
| captureHomeMusic | on / off |

同一浏览器、同一源中的存档直接读取。保留原 captured 包含 8 时至少解锁第 10 关的兼容处理。本次修复旧脚本在 levels 初始化前读取存档造成的 TDZ 异常，加载顺序改为关卡数据就绪后再恢复进度。

浏览器按源隔离 localStorage。桌面 `file://` 文件、`http://localhost:5173`、`http://127.0.0.1:5173`、不同浏览器或端口不会自动共享存档。新项目不能绕过浏览器隔离读取原文件存档。

从旧桌面版本迁移：在原 HTML 所在浏览器打开原游戏，按 F12 打开控制台，粘贴以下完整代码（仅导出该游戏四个键），保存下载的 JSON；再打开新游戏“设置 → 导入旧存档”。导入会替换新游戏这四个键，建议先用“导出存档”保留已有记录。

```js
(() => {
  const keys = ['animal-catcher-v018-progress','animalCatcherToolsV019','captureSound','captureHomeMusic'];
  const data = {format:'animal-catcher-save-v1',values:Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]))};
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a = document.createElement('a'); a.href=url; a.download='animal-catcher-save.json'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
})();
```

导入先校验全部字段，再写入；无关 localStorage 键不变。编辑器试玩采用独立内存进度/道具库存，关闭或刷新后清除，不读写正式进度。
