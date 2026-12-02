"""Compose like-size comparison panels from actual web / production game screenshots. Check binary identity first."""
import hashlib
import json
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[2]
out = root / "docs/v0262/comparison"
def read(path):
    return json.loads(path.read_text("utf-8"))
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def font(size):
    return ImageFont.truetype(os.environ.get("AC_CJK_FONT","C:/Windows/Fonts/msyh.ttc"),size)
web = read(out / "web/record.json")
assert web["passed"]
records = [(path, read(path)) for side in ["wechat", "wechat-development"] for path in (out/side).glob("*-record.json")]
assert len(records)==6
for path, run in records:
    assert run["passed"] and run["errors"]==[], path
    dist = "dist-test" if path.parent.name.endswith("development") else "dist"
    assert run["binary"]["sha256"] == sha(root/"wechat-minigame"/dist/"game.js"), path
    for artifact in run["screens"]+run["movies"]:
        ext = ".mp4" if artifact in run["movies"] else ".png"
        assert artifact["sha256"] == sha(path.parent/(artifact["name"]+ext)), artifact
webshots = {s["name"]:s["sha256"] for s in web["screens"]}
pairs = [("album","动物图鉴"),("detail","未解锁动物详情"),("first-win","首次通关 · 小鸡"),("energy","体力不足"),("inventory","道具背包及获取"),("ad-unavailable","正式包广告不可用"),("signin","每日签到"),("milestones","图鉴收集奖励"),("rescue","失败救援"),("loss","放弃救援后的结算")]
index = []
(out/"pairs").mkdir(exist_ok=True)
for stem,title in pairs:
    sources = [out/side/(stem+".png") for side in ["web","wechat"]]
    assert sha(sources[0])==webshots[stem]
    panel = Image.new("RGB",(822,840),"#f9f8f3")
    draw = ImageDraw.Draw(panel)
    draw.text((14,7),title,font=font(21),fill="#203e30")
    for x,label,source in zip([14,418],["正式网页版","微信正式构建 · Canvas 宿主"],sources):
        draw.text((x,43),label,font=font(15),fill="#46624e")
        with Image.open(source) as im:
            assert im.size == (390,757)
            panel.paste(im.convert("RGB"),(x,72))
    target=out/"pairs"/(stem+".png");panel.save(target)
    index.append({"scene":title,"file":"pairs/"+target.name,"sha256":sha(target),"sources":[{"file":p.relative_to(out).as_posix(),"sha256":sha(p)} for p in sources]})
(out/"pairs.json").write_text(json.dumps(index,ensure_ascii=False,indent=2)+"\n","utf-8")
print("Verified",len(records),"Canvas operation records;",len(index),"same-size pairs")


runs = {run["scenario"]:run for _, run in records}
tools = runs["tools"]["movies"][0]
rescue = runs["rescue"]["movies"][0]
obs = rescue["observations"]
grant = runs["ad-grants"]["grants"]
lines = [
    "# 网页与微信小游戏运营场景实测",
    "",
    f"网页版取自实际启动的生产资源 player-dist。微信画面取自实际执行的发布构建 game.js。两端都使用 Windows 桌面 Chrome 和真实页面触控事件。浏览器版本为 {web['environment'].split('Chrome ')[1].split(',')[0]}。",
    "",
    "网页版视口为 390×757 CSS 像素。微信宿主视口为 390×844，截图取安全区域内 390×757，不缩放原始游戏画面。微信运行时的素材通过本地已安装分包加载。此次录像涵盖桌面 Canvas 宿主的画面和触控操作。手机扬声器、实际手感、手机前后台回调及扫码体验仍须在本轮真机验收中确认。",
    "",
    "## 界面对照",
    "",
    "| 场景 | 可见表现及平台差异 |",
    "|---|---|",
]
notes = [
    "同一新档，按图鉴编号展示小鸡、小猫等动物。均显示分类和总进度。微信将返回入口固定在卡片滚动区之外。",
    "同一只未解锁小鸡。两端使用对应剪影、分类及解锁条件。微信 Canvas 与网页原生控件的字形和换行略有差异。",
    "两端分别通过正式第一关的实际选球输入触发新动物展示。小鸡立绘、加入图鉴提示、当前分类进度可见。",
    "前五关已解锁且体力为零的隔离存档，实际点击第六关。微信另显示恢复时间及每日广告次数。",
    "同一初始库存，四项均为 3。网页版带最近流水的折叠入口，微信以道具行及获取按钮为主。",
    "正式包请求广告后库存保持，网页在弹窗中保留提示，微信按当前游戏提示层样式显示。",
    "均展示七天奖励和领取入口。已实际领取后再次点击与重启复核，同一自然日只有一笔奖励。",
    "展示分类分段、达标数量和奖励，支持滚动查看。另用已满足五只条件的合法隔离进度复核领取及重启。",
    "实际进入稳定失败状态。生产包显示复活广告不可用，保留放弃入口。开发包的模拟广告与复活实测见下方录像。",
    "实际点击放弃后展示挑战失败。网页版与微信版使用各自的已发布第一关队列，弹窗下方不是同步运行时刻。",
]
for (stem,title),note in zip(pairs,notes):
    lines.append(f"| [{title}](pairs/{stem}.png) | {note} |")
lines += [
    "",
    "10 组合成图均直接拼接原始 PNG。每张截图及合成图的 SHA-256 见 [pairs.json](pairs.json)。",
    "",
    "## 实际触控与存档记录",
    "",
    f"- [四种道具录屏](wechat/four-tools.mp4)使用正式包，时长 {tools['durationSeconds']:.2f} 秒，共采集 {tools['frames']} 帧。无历史时按撤回、重复增加第六槽均未重复扣减。随后实际完成加槽、选球、撤回、从第二排取球、使用捕捉网。每种工具库存由 3 到 2，共四笔使用流水。撤回还原整份运行状态；捕捉网使用前后有效像素由 {tools['observations']['pixelsBeforeNet']} 减至 {tools['observations']['pixelsAfterNet']}。[输入与读档记录](wechat/tools-record.json)",
    f"- [救援与并行吸附录屏](wechat-development/rescue-and-parallel-capture.mp4)使用明确标注测试广告的开发包，时长 {rescue['durationSeconds']:.2f} 秒，共采集 {rescue['frames']} 帧。第一关连续点第一列五次形成失败。提前关闭与播放失败均未复活；完整观看后，球 49、16 被移往独立救援槽。再点第三列，普通球 5 捕捉 7 像素，救援球 49 和 16 分别捕捉 4 和 2 像素，三颗球消除的 13 个原始像素各不相同。实际渲染中有 {obs['observed']['framesWithBothZones']} 帧同时绘出普通区与救援区的飞行色块，单帧最多 {obs['observed']['peakSimultaneousColors']} 种飞行色。屏幕录像采集频率与游戏渲染采样频率不同。[两区吸附与广告流水](wechat-development/rescue-record.json)",
    f"- 救援后重新打开游戏，通过首页继续同一挑战，实际输入余下 {len(runs['rescue']['recoveredFirstWin']['columns'])} 次选球并首次解锁小鸡。存档记录一次救援、通关且未扣体力。[救援后通关截图](wechat-development/revived-first-win.png)",
    f"- 开发包通过实际完整观看分别发放撤销道具 1 个和体力 2 点。重启时库存为 {grant['inventory']['undo']}，体力为 {grant['energy']}，两笔广告奖励有独立流水。正式包实际点击道具广告后，提示不可用且库存保持初始值。[模拟广告正向测试](wechat-development/ad-grants-record.json) · [正式广告不可用](wechat/screens-record.json)",
    "- 四个分类分别真实点选并等待对应剪影绘出，在海洋分类执行触摸滑动，检查后续编号可见。实际领取里程碑、重复点已领取和重启均复核，只有一笔流水。[图鉴触控输入](wechat/screens-record.json) · [里程碑及体力](wechat/rewards-record.json)",
    "",
    "另从图鉴奖励实际关闭弹窗、返回首页并打开签到。Canvas 本帧含首页标题、开始捕捉与签到记录，图鉴列表及奖励页标题均已离开。[签到返回路线截图](wechat/signin-after-album.png)",
    "",
    "## 数据来源及复现",
    "",
    "所有测试使用独立临时浏览器存档。首胜、道具操作、救援、签到通过游戏界面产生。零体力和已有五只同类动物两个前置条件采用独立存档夹具，具体字段记录于相应 JSON。全部网页触控过程见 [网页操作记录](web/record.json)。",
    "",
    f"- 正式微信 game.js SHA-256 为 `{runs['tools']['binary']['sha256']}`。",
    f"- 开发微信 game.js SHA-256 为 `{runs['rescue']['binary']['sha256']}`。",
    f"- 正式包道具录像 SHA-256 为 `{tools['sha256']}`。",
    f"- 开发包救援录像 SHA-256 为 `{rescue['sha256']}`。",
    "",
    "两段 MP4 取自实际 Canvas 画面的 Chrome DevTools Protocol 截屏流，保留采集时间差后编码为 30 fps H.264，无录制音轨。游戏动作通过浏览器触控注入；宿主记录实际 draw 调用、分包加载及写入本地存储的数据。开发包的复活路径使用共享引擎寻找测试输入，随后逐次触摸游戏验证。",
    "",
    "在工程根目录构建网页版和两个微信包，安装 Chrome、FFmpeg、Python 与 Pillow 后运行以下命令。",
    "",
    "```powershell",
    "node wechat-minigame/tests/operations-web.mjs",
    "foreach ($case in 'screens','result','tools','rescue','rewards','ad-grants') { node wechat-minigame/tests/operations-canvas.mjs $case; if ($LASTEXITCODE) { throw $case } }",
    "python wechat-minigame/tests/operations-sheets.py",
    "```",
    "",
]
(out/"README.md").write_text("\n".join(lines),encoding="utf-8")
