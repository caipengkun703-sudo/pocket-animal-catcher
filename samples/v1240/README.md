# 口袋动物捕捉 · Stage2.4

在 V1.2.0 Stage2.3 标签版 f2d8c8100a91e2bdae9256262581ec3a3311c74c 上，使用 Node 24 运行以下命令。完整旧交付资料位于 D:/AnimalCatcher，重新打包务必使用全新的输出目录及 ZIP 路径。--check-only 只读源文件，在内存验证重放与归档内容。

```
npm test
npm run test:wechat
node samples/v1240/freeze.mjs --check-only
node samples/v1240/freeze.mjs D:/AnimalCatcher D:/AnimalCatcher/v120-stage3-review/remaster-125-v2-final D:/AnimalCatcher/remaster-125-v2-final.zip
```

完整回归 1,357 / 1,357 通过（full.txt）。微信专项 326 / 326 通过（wechat.txt），含全量中的重合项目，按独立命令分别统计。未以本机测试代替真机验收。125 份证据全量独立回放 6,236 步、6,361 帧，166 对绑定各双选一次，全部余 0。125 关的 250 组历史轨迹与当前通过验收的队列逐组核对，复核 100 万局归档记录，未重复模拟。八个换位逐个对照原配置还原，层级、身份、像素与素材全部保持。

- remaster-125-v2-final.zip（36,429,785 B） SHA-256 ee4fefb2355614c4920b2be3d2dd51c37d89c28cbc3ec50869a5657f5f7fe7bc
- manifest.json SHA-256 f3863c6d958109ddd3be26ad8b649a4cd0ec26d77bc7c71511069f340f19fd80
- SHA256SUMS.txt（887 项） SHA-256 395e3eef5f7c027ff55faf249b15674d968fd504494ae1a7dbb3aaed693ed03f
- 20 个共享引擎文件的规范映射 SHA-256 b42961925ad371ac5a470898c4fe35dc29a2fb8dadfc4b1cf88836553036c454

包内 protection.json 记录游戏引擎、正式运行文件及原交付包保护。此步骤只建立正式重制数据基线，未并入 V1.1.0。
