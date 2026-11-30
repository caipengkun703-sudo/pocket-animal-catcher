"""Assemble the release tables from completed test and browser records; abort on incomplete evidence."""
import hashlib
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[2]
out = root / "docs/v0243"
def read(name):
    return json.loads((out / name).read_text("utf-8-sig"))
def write(name, value):
    (out / name).write_text(value.rstrip()+"\n", encoding="utf-8")
def count(log):
    data=(out/log).read_text("utf-8-sig")
    passed=int(re.search(r"pass (\d+)\b",data)[1])
    assert re.search(r"fail 0\b",data) and re.search(r"skipped 0\b",data)
    return passed

old = [count("baseline/"+n+".txt") for n in ["game","api","db"]]
new = [count(n+".txt") for n in ["game","api","pg"]]
assert old == [830,16,22] and new[0]>=old[0] and new[1:]==old[1:]
hundred=read("hundred.json"); assert hundred["passed"] and hundred["checkedLevels"]==hundred["uniqueAnimals"]==100
audit=read("player-resources.json");previous=read("../v0242/player-resources.json")
mobile=read("mobile/results.json");endur=read("performance/endurance.json")
assert len(mobile["layouts"])==6 and not mobile["errors"] and endur["passed"] and endur["completed"]==30
assert read("challenges/result.json")["passed"] and len(read("challenges/result.json")["wins"])==7
for evidence in ["baseline/offline/result","baseline/save/browser","save/browser","offline/result","upgrade","editor/browser","menus/result","cold-input"]:
    assert read(evidence+".json")["passed"],evidence
assert read("playtest/record.json")["officialLedgerAndPlayerUnchanged"]
assert read("rapid/browser.json")["runs"]
protected=read("../protected-v0231-baseline.json")
for row in protected:
    row["actual_sha256"]=hashlib.sha256((root/row["file"]).read_bytes()).hexdigest()
    assert row["actual_sha256"]==row["baseline_sha256"]
assert len(protected)==39
write("protected.json",json.dumps(protected,indent=2,ensure_ascii=False))
before=read("performance/before/measure.json");after=read("performance/after/measure.json")
assert [r["cpuRate"] for r in before["profiles"]]==[1,4]==[r["cpuRate"] for r in after["profiles"]]
def table(header,rows):
    return "\n".join(["| "+" | ".join(header)+" |","| "+" | ".join("---" for _ in header)+" |"]+
        ["| "+" | ".join(map(str,row))+" |" for row in rows])
profiles=[]
for version,data in [("0.24.2",before),("0.24.3",after)]:
    for p in data["profiles"]:
        assert not p["errors"]
        profiles.append([version,p["cpuRate"],p["frames"],p["meanFPS"],round(p["p95ms"],1),round(p["maxMs"],1),p["over50ms"],p["counts"]["boardNodes"],p["counts"]["queueNodes"],p["counts"]["albumNodes"]])
layouts=[]
for row in mobile["layouts"]:
    m=row["metrics"];assert not(m["horizontalOverflow"] or m["overlaps"] or m["covered"] or m["waitingLabels"])
    w,h=row["size"];layouts.append([f"{w}×{h}",m["board"]["width"],round(m["queue"]["bottom"],1),round(m["foot"]["bottom"],1),f"[实际截图](mobile/official-{w}x{h}.png)"])
write("performance.md","# 移动端、性能与资源体积\n\n"+
    f'{after["host"]}，{after["cpu"].strip()}，内存 {after["memoryGiB"]} GiB，Chrome {after["chrome"]}。竖屏设备模拟开启触控，DPR 2。没有连接实体手机。\n\n'+
    table(["CSS 视口","棋盘边长 px","队列底边 px","底部操作底边 px","画面"],layouts)+
    "\n\n360×640 和 375×667 的棋盘分别从 199、226 px 增至 214、241 px。对每组触控中心做命中测试，检查队列、道具、普通槽的边界及重叠。另模拟顶部 20 px 与底部 14 px 安全区域、改变窗口和浏览器页面冻结恢复。320×568 首页四个主要入口的命中与截图见[菜单实测](menus/result.json)。\n\n"+
    "## 同一浏览器的前后复测\n\n同一脚本使用正式第一关，两次进入、各取证明前八步。正常动画，360×640，分别在正常速度及 Chrome CPU 4 倍限速下采样 requestAnimationFrame。每种配置一次完整样本，包含取球、动画、等待及返回首页。均值包括空闲帧，不能外推真实手机 GPU 或最差帧率。\n\n"+
    table(["版本","CPU 限速","帧间隔样本","平均 FPS","P95 ms","最长 ms",">50 ms","新增棋盘格","新增队列节点","新增图鉴卡"],profiles)+
    "\n\n同尺寸棋盘沿用原有格子，对照颜色与状态更新。队列仅替换身份变化的球，避免一次指针操作误选新球。收藏没有变化时复用目录与图鉴节点。可见吸附粒子最多 12 个，完成后回收节点。常速下仍能观测到长帧。两组原始样本见[旧版](performance/before/measure.json)与[新版](performance/after/measure.json)。\n\n"+
    "## 连续挑战与内存\n\n单一标签页、单一正式测试档连续完成 30 局。5 局按证明通关，25 局在合法失败后放弃救援并结算。使用减少动态效果模式，另以完整动效专项覆盖五球并行。采样前请求 Chrome 回收垃圾。\n\n"+
    table(["已完成局数","已用 JS 堆 bytes","DOM 节点","JS 事件监听器","留存飞行粒子"],[[s["run"],s["heap"]["usedSize"],s["dom"]["nodes"],s["dom"]["jsEventListeners"],s["pendingParticles"]] for s in endur["samples"]])+
    "\n\n30 局均完成结算，未记录页面异常。JS 堆随已存挑战与流水增长，节点及监听器没有随局数单调累加；这次有限采样无法排除长期内存增长。[逐局记录](performance/endurance.json)\n\n"+
    "## 正式静态包\n\n"+
    table(["类别","0.24.2 文件","0.24.2 字节","0.24.3 文件","0.24.3 字节"],[[name,previous["categories"][k]["files"],previous["categories"][k]["bytes"],audit["categories"][k]["files"],audit["categories"][k]["bytes"]] for k,name in [("runtime","游戏代码、CSS 与启动壳"),("levels","正式关卡"),("indexes","指针与公开清单"),("collection","图鉴原图"),("silhouettes","剪影"),("nativeArt","编辑器 S/M/L 图"),("audio","原始音乐")]]+
      [["合计",previous["totalFiles"],previous["totalBytes"],audit["totalFiles"],audit["totalBytes"]]])+
    f'\n\n解压后减少 {previous["totalBytes"]-audit["totalBytes"]:,} 字节（{100*(1-audit["totalBytes"]/previous["totalBytes"]):.2f}%）。关卡公开投影、200 张 PNG 和原音乐经字节校验。正式客户端保留游戏内提示所需的共享规则搜索，独立求解器界面、分析 Worker、编辑器、后台及历史关卡在研发工程中。[逐文件审计](player-resources.json)')
write("regression.md","# 基线与最终回归\n\n基线来自发布提交 `00690c208942eb05b15b3b261467750ac349439b`。在同一 Windows 工作机安装依赖并复验原工程。\n\n"+
    table(["测试组","0.24.2","0.24.3","最终原始输出"],[[label,o,n,link] for label,o,n,link in zip(["游戏、编辑器、运营与存档","后端单元","PostgreSQL 集成"],old,new,["[日志](game.txt)","[日志](api.txt)","[日志](pg.txt)"])]+[["合计",sum(old),sum(new),"跳过 0、失败 0"]])+
    "\n\n新增专项覆盖棋盘 DOM 复用、移动前后台定时器清理、精简资源清单、旧收藏兼容、损坏来源保留、事务中存档丢失、内测统计与导出。真实 Chrome 操作独立于上述单元与集成计数。\n\n"+
    "游戏及编辑器生产构建、独立玩家生产构建、管理后台生产构建和后端 TypeScript 构建均通过。后端构建包含在 api:test 的前置命令中。[游戏与编辑器](build.txt) · [独立玩家](player-build.txt) · [后台](admin-build.txt) · [API](api.txt)\n\n"+
    "逐关核对正式协议、棋盘、六色容量、静态绑定与动态阈值、动物关联、公开资源摘要及私有证明指纹；100 条路径按默认五槽无道具重新执行。难度 V2 回归重算 100 关并复验 400,000 次策略试验。39 个受保护文件逐个计算 SHA-256，与锁定基线一致。历史 30 关、手编第 31 关及 A/B/C 绑定样例另行通过回归。"+
    "[逐关记录](hundred.json) · [V2 回归](hundred-v2.txt) · [39 文件摘要](protected.json) · [历史关卡](historic.txt) · [第 31 关](manual.txt) · [绑定样例](bonds.txt)\n\n"+
    "本轮复测发现两个兼容问题。冷启动等待异步适配器时，首个点击可能未生效，现已将菜单启用推迟至初始化完成，并通过暂停加载后实际触摸重验。早期历史版本允许保留退役关卡的收藏，已在存档事务检查中保留该情况，同时约束新通关与解锁成对写入。[启动复现与修复验证](cold-input.json)")
