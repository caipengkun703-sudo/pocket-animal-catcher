"""Assemble the first-stage hand-off from the saved evidence. No algorithmic target is inferred from playtesters."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

root=Path(__file__).resolve().parents[2]
out=root/"docs/v0251"
def read(p):return json.loads(p.read_text("utf-8-sig"))
def put(p,data):p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
data=read(out/"levels.json")
rows=data["rows"]
intro=rows[:10]
browser=read(out/"browser/result.json")
assert browser["passed"] and len(browser["wins"])==10 and all(not w["tools"] and not w["revives"] for w in browser["wins"])
assert read(out/"save-upgrade.json")["passed"] and read(out/"csv-qa.json")["passed"] and read(out/"chart-qa.json")["passed"]
protected=read(root/"docs/protected-v0231-baseline.json")
for row in protected:
    row["current_sha256"]=sha(root/row["file"]);row["identical"]=row["current_sha256"]==row["baseline_sha256"]
assert len(protected)==39 and all(r["identical"] for r in protected)
put(out/"protected.json",protected)
snapshot=root/"campaign/v0251/baseline/release-v0250.json"
assert sha(snapshot)==sha(root/"public/expert100-v2/release.json")
put(out/"baseline-fingerprints.json",{"sourceCommit":"aa9eb338ec34f15651a3d887e0a9d211a54b15f0","backupFileSha256":sha(snapshot),
    "originalPlayerZipSha256":sha(root/"docs/v0250/distribution/animal-catcher-v0250-player-web.zip"),
    "entries":[{"levelId":r["id"],"animalId":r["animalId"],"version":r["before"]["version"],"fingerprint":r["before"]["fingerprint"]} for r in rows]})
def testcount(path):
    s=path.read_text(encoding="utf-8-sig");assert re.search(r"fail 0\b",s) and re.search(r"skipped 0\b",s)
    return int(re.search(r"pass (\d+)\b",s)[1])
counts=[testcount(out/f) for f in ["tests.txt","api.txt","db.txt"]]
assert all(read(out/f)["passed"] for f in ("baseline-replay.json","release-r1-recheck.json"))
countsByStatus=Counter(row["status"] for f in (root/"campaign/v0251").rglob("progress.json") for row in read(f)["trace"])
def mean(key,side):return sum(r[side][key] for r in intro)/10
def rate(r,k):return r[k]["samples"]["holdout"]["strategies"]["release-slots"]["rate"]
hits=sum(r["eligible"] is True for r in intro)
for r in rows:
    for k in ["before","after"]:
        for g in ["search","holdout"]:
            assert len(r[k]["samples"][g]["strategies"])==4 and all(m["runs"]==1000 for m in r[k]["samples"][g]["strategies"].values())
releaseTrials=sum(m["runs"] for r in rows for s in r["after"]["samples"].values() for m in s["strategies"].values())
put(out/"summary.json",{"releaseR2":data["release"],"optimized":10,"originalQueues":90,"metBothIndependentTargets":hits,
  "baselineTrials":800000,"newQueueTrials":80000,"trialsRepresentingPlayableRelease":releaseTrials,"attempts":dict(countsByStatus),"tests":counts,
  "browserWins":10,"projectionScope":"Selected proof states. Algorithms on fixed seeds; no human participants."})
lines=["# V0.25.1 关卡重排 · 第一阶段试玩","",
  "独立复核中，前 10 关有 **"+str(hits)+"/10** 同时满足策划指定的 V2 分数与优先释放槽位胜率区间。第 11—100 关保留 V0.25.0 原队列、原版本和原证明。阶段一未发布至公网。","",
  "## 开始试玩","",
  "解压阶段包后，在安装 Node.js 的 Windows 上双击 `Start-Playtest.cmd`，打开 [独立测试存档，可任选关卡](http://127.0.0.1:8251/play/?campaign=internal)。[顺序挑战入口](http://127.0.0.1:8251/play/) 使用该源地址的普通存档。关卡目录仍有 100 项，建议优先体验第 1、4、5、8、9、10 关。首次完整安装后支持断网重开。关闭命令窗口可停止文件服务。","",
  "手动启动可在解压根目录运行 `node tools/serve-player.mjs 8251 play`。如仅安装了 Python 3，可运行 `python -m http.server 8251 --bind 127.0.0.1 --directory play`，此时从 [根路径测试入口](http://127.0.0.1:8251/?campaign=internal) 进入。静态托管时只上传 `play/` 内的文件。阶段包其余目录含研发证明及原高难度备份。","",
  "## 独立复核","",
  "| 关卡 | 原 V2 → 阶段一 | 原释放槽位胜率 → 阶段一 | 原唯一决策 → 阶段一 | 原最长高压 → 阶段一 |","| --- | ---: | ---: | ---: | ---: |"]
for r in intro:
    b,a=r["before"],r["after"]
    lines.append(f'| {r["name"]} | {b["samples"]["holdout"]["score"]} → {a["samples"]["holdout"]["score"]} | {rate(r,"before"):.1%} → {rate(r,"after"):.1%} | {b["uniqueDecisions"]} → {a["uniqueDecisions"]} | {b["longestHighRun"]} → {a["longestHighRun"]} |')
lines+=["",f'前十关平均释放槽位胜率由 {sum(rate(r,"before") for r in intro)/10:.2%} 升至 {sum(rate(r,"after") for r in intro)/10:.2%}。四槽及以上的稳定状态由 {sum(r["before"]["highSteps"] for r in intro)} 步降至 {sum(r["after"]["highSteps"] for r in intro)} 步。最长连续高压区间逐关取平均，由 {mean("longestHighRun","before"):.1f} 步降至 {mean("longestHighRun","after"):.1f} 步。',
  "", "第 1 关所选证明前五个决策状态各有四种可继续通关的选择。这项测量只覆盖证明路径上的这些状态。第 8 关仍有连续 11 步高压，是本轮值得重点试玩的一关。第 5、10 关与各自上一关相比，实测分数下降、释放槽位胜率上升。",
  "", "查看 [离线难度曲线](curve.html)、[100 关 CSV](levels.csv) 和 [100 关完整记录](levels.json)。CSV 胜率按 0–1 存储，可设置百分比格式。JSON 记录两组模拟的胜局、分母、种子及评分，列出每颗移动球的旧新位置、证明、静态联合选取与动态激活。位置坐标采用从零开始的列和行。","",
  "## 数据与证据","",
  f'原百关两组四策略实际运行 800,000 局；10 个新队列又运行 80,000 局完整双组样本。对应试玩包的 100 关合计 {releaseTrials:,} 局，其中 90 关沿用完全相同内容的实测结果。小样本搜索与其他入围者的试验另计。原百关备份及指纹可在 [备份索引](baseline-fingerprints.json) 查阅。',
  "", f'共记录 {sum(countsByStatus.values()):,} 次候选尝试。各状态数量见 [机器汇总](summary.json)。预算耗尽归入未知，只有能用共享引擎生成并重放通关证明的队列才会入围。保留两组种子独立性，先冻结候选内容和指纹，再执行第二组复核。',
  "", "所有 100 关通过正式协议、六色容量、静态绑定与五槽无道具重放。前 10 关的原动态阈值均为空；后 90 关的阈值原样保留，并逐关记录原引擎实际激活的球与步数。100 个动物关联一致，200 张玩家图鉴与剪影逐字节一致。",
  "",f'全量游戏与编辑器测试 {counts[0]} 项、后端单元 {counts[1]} 项、数据库集成 {counts[2]} 项通过。另执行了 3 项原有 Python 汇总测试。研发构建、原静态玩家构建及阶段一静态构建成功。[测试日志](tests.txt) · [阶段构建](stage-build.txt) · [39 文件哈希](protected.json)',
  "", "Windows Chrome 断网并停止静态服务后，在界面中完成教学及全部十关，无道具、无救援获胜。额外实际使用撤销、核对体力扣减与首次收藏。第 4 关观测到三球并行、重复像素为零。从旧版升级时已经通关的收藏正确保留，未完成的第 2 关按旧版本完成，下一局使用新队列。[浏览器记录](browser/result.json) · [升级与老存档](save-upgrade.json)",
  "", "## 范围与局限","",
  "难度指标来自固定策略和有限样本。唯一正确、平均可通关选择、四槽压力均基于经验证的证明路径；分支覆盖率见逐关报告。没有真人新手测试，开局体验仍待策划判断。第 11—100 关尚未进入优化验收；全百关最终难度递进与最终版本等待后续阶段。",
  "", "阶段包将本页和报告放在 `review/`，前十关独立配置与证明位于 `campaign/v0251/stage1/levels/`，原高难度玩家包位于 `dev-backup/`。完整研发历史沿用 V0.25.0。若恢复工程，可在具有基线提交 `aa9eb33` 的克隆中执行 `git fetch /path/to/stage1-incremental.bundle HEAD:refs/heads/review-v0251-stage1`，再检出该分支并运行 `npm ci`。工具参数和复跑方法见 [优化工具说明](tool.md)。"]
(out/"README.md").write_text("\n".join(lines)+"\n",encoding="utf-8")
