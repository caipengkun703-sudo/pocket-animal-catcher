"""Collect observed release evidence. Run from the repository root after the documented checks."""
import hashlib
import json
import re
from pathlib import Path
from statistics import median

root=Path(__file__).resolve().parents[2]
out=root/"docs/v0250"

def read(path):
    return json.loads((out/path).read_text(encoding="utf-8-sig"))

def md(path,lines):
    (out/path).write_text("\n".join(lines)+"\n",encoding="utf-8")

def write(path,data):
    (out/path).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

def passed(folder,name):
    log=(out/folder/(name+".txt")).read_text(encoding="utf-8-sig")
    assert re.search(r"fail 0\b",log) and re.search(r"skipped 0\b",log)
    return int(re.search(r"pass (\d+)\b",log)[1])

protected=json.loads((root/"docs/protected-v0231-baseline.json").read_text("utf-8"))
for item in protected:
    item["current_sha256"]=hashlib.sha256((root/item["file"]).read_bytes()).hexdigest()
    item["identical"]=item["current_sha256"]==item["baseline_sha256"]
assert len(protected)==39 and all(r["identical"] for r in protected)
write("protected.json",protected)
base=[passed("baseline",n) for n in ("game","api","db")]
current=[passed("",n) for n in ("game","api","db")]
levels=read("hundred.json")
rules=read("web-rules.json")
offline=read("offline/result.json")
assert levels["passed"] and rules["passed"] and offline["passed"]
assert len(rules["rows"])==levels["checkedLevels"]==100
assert all(r["replayed"] and r["slots"]==5 and not r["usesTools"] for r in levels["levels"])
assert read("save/browser.json")["passed"] and read("update.json")["passed"]
assert len(read("limited-cache.json"))==2
for name in ("chrome","msedge"):
    web=read("browser/"+name+"/result.json")
    assert web["passed"] and not web["errors"] and len(web["portrait"])==6
md("regression.md",[
    "# 自动化测试、构建与百关回归", "",
    "| 检查 | V0.24.3 基线 | V0.25.0 | 原始记录 |","| --- | ---: | ---: | --- |",
    *[f"| {label} | {a} | {b} | [基线](baseline/{name}.txt) · [本次]({name}.txt) |"
      for label,name,a,b in zip(("游戏、编辑器及共享模块","后端单元","PostgreSQL 集成"),("game","api","db"),base,current)],
    "",f"原有 {sum(base)} 项 Node 测试复验通过。本次 Node 共 {sum(current)} 项通过，无失败或跳过。另有 3 项 Python 离线汇总专项通过。数据库测试仅用于保留的研发后台。[汇总专项日志](test-merge.txt)",
    "", "生产构建通过 Vue 类型检查、完整游戏与编辑器构建、独立玩家静态构建、管理端构建；后端测试命令亦会先编译 TypeScript。[工程构建](build.txt) · [玩家构建](player-build.txt) · [管理端构建](admin.txt) · [后端构建及测试](api.txt)",
    "",f"R{levels['releaseId']} 清单 SHA-256 为 `{levels['manifestSHA256']}`。100 个稳定关卡 ID 对应 {levels['uniqueAnimals']} 个唯一动物。逐关核对协议、六色容量、绑定、排序、校验值、五槽无道具实际通关与发布资源。{levels['byteIdenticalAnimalImages']} 张 PNG 与工程原图逐字节一致。[逐关记录](hundred.json) · [基线记录](baseline/hundred.json)",
    "",f"网页构建剥离完整解答生成、关卡生成及证明验证入口。动态绑定和捕捉网保留原来所需的布尔可行性判断和搜索预算。与完整引擎逐步比较了 {sum(r['steps'] for r in rules['rows'])} 次状态转换、动态绑定探查次数，以及各关相同种子下的开局捕捉网方案。全部一致。游戏内提示仅标出当前合法选球；编辑器保留完整求解能力。[网页规则逐关对照](web-rules.json)",
    "", "39 个受保护文件全数与历史基线 SHA-256 相同。[逐文件结果](protected.json) · [校验日志](protected.txt)",
    "", "源代码提交为 `5175a3e`，基线为 `9441be4`。完整工程 ZIP 的 `git-history/commits.txt` 和 `git-history/source.json` 记录最终交付提交。解包、成员校验和重新构建记录随完整 ZIP 交付。"
])

audit=read("player-resources.json");before=read("../v0243/player-resources.json")
loads=read("loading.json");assert len(loads["runs"])==6
def typical(v,key):return median([r[key] for r in loads["runs"] if r["version"]==v])
def ext(x):return sum(f["bytes"] for f in audit["files"] if f["name"].endswith(x))
cats=audit["categories"]
md("performance.md",[
    "# 静态包与首次加载实测","",
    f"V0.25.0 包含 {audit['totalFiles']} 个文件，解压 {audit['totalBytes']:,} 字节；ZIP 为 {read('web-zip.json')['bytes']:,} 字节。V0.24.3 解压 {before['totalBytes']:,} 字节，新增 {audit['totalBytes']-before['totalBytes']:,} 字节。图鉴展示图与剪影沿用原始 PNG。",
    "","| 资源 | 字节 |","| --- | ---: |",
    *[f"| {label} | {size:,} |" for label,size in [("JavaScript（含 Service Worker）",ext(".js")),("CSS",ext(".css")),("HTML",ext(".html")),("100 关 JSON",cats["levels"]["bytes"]),("清单与版本指针",cats["indexes"]["bytes"]),("200 张图鉴图及剪影",ext(".png")),("原始首页音乐 MP3",ext(".mp3")),("静态响应头",cats["hosting"]["bytes"])]],
    "", "点击、吸附及通关音效由 Web Audio 合成，代码体积计入 JavaScript。[逐文件 SHA-256、构建模块及字节数](player-resources.json)",
    "",f"测试使用 {loads['os']}、{loads['cpu'].strip()}、{loads['memoryGiB']} GiB、Chrome {loads['browser']}，390×844 触控模拟，DPR 2。每版各三次冷启动，分别新建空浏览器配置。回环 HTTP 测试服务器对所有页面和 Worker 请求施加 40 ms 延迟下限及合计 10 Mbit/s 吞吐上限，不启用 CPU 节流和传输压缩。",
    "","| 指标（三次中位数） | V0.24.3 | V0.25.0 |","| --- | ---: | ---: |",
    *[f"| {label} | {typical('0.24.3',key):,.0f} | {typical('0.25.0',key):,.0f} |" for key,label in [
      ("fcpMs","首次内容绘制（ms）"),("playableMs","开始按钮可操作（ms）"),("offlineReadyMs","完整离线就绪（ms）"),
      ("serverPayloadByPlayable","可操作之前服务端已发送的响应体（字节）"),("allServerPayloadBytes","完整就绪阶段服务端响应体合计（字节）")]],
    "", "新版先验证 100 关，开放开始按钮，让图鉴继续在后台安装。离线状态指示等候图鉴安装与启动壳均通过校验。表中传输量包含浏览器与 Service Worker 的重复请求，不含 HTTP 头。开始按钮可操作指首页完成初始化；新玩家仍需选择教学或跳过。测量使用受控的本机网络模型，公网 CDN 与手机实测延迟有待部署后采样。[六次原始测量](loading.json)"
])
