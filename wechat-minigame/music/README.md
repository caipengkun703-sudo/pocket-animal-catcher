# 音轨来源

首页使用网页版既有的 30 秒原创循环。构建时从 `game/index.html` 的 `homeBgm` 元素提取 MP3 原始字节，输出至 `assets/audio/home.mp3`。原录音为 44.1 kHz 双声道，192 kbit/s。

网页版在战斗中暂停首页音乐。微信版为战斗和教学新增一首 8 小节、100 BPM 的原创拨弦循环，长 19.2 秒。`render-score.mjs` 保存旋律、和声、演奏包络及合成参数。要重新导出音轨，可在安装了 FFmpeg 的电脑上运行 `node wechat-minigame/music/render-score.mjs`。常规构建直接使用随库的 `battle.mp3`，格式为 32 kHz 单声道，64 kbit/s。

微信宿主在第一次有效触摸后通过 `wx.createInnerAudioContext` 循环播放相应场景的本地文件。页面进入后台时暂停，回到前台时按音乐设置恢复。点击、吸附和结算音效由 `wx.createWebAudioContext` 合成，保留独立音效开关。真实手机的外放音量、系统静音和蓝牙设备切换需分别试听。
