"""Build the stand-alone reviewer chart from verified before/after records."""
import json
from html import escape
from pathlib import Path

root=Path(__file__).resolve().parents[2]
folder=root/"docs/v0251"
records=json.loads((folder/"levels.json").read_text("utf-8"))["rows"]
first=records[:10]
def metric(row,side,key):
    x=row[side]["samples"]["holdout"]
    return x["score"] if key=="score" else x["strategies"]["release-slots"]["rate"]*100
def plot(rows,key,label):
    w,h=780,208;left,top=42,12
    X=lambda i:left+(w-left-16)*i/(len(rows)-1)
    Y=lambda y:top+(h-top-30)*(1-y/100)
    band=lambda r,i:r["target"][key][i]*(1 if key=="score" else 100)
    polygon=[(X(i),Y(band(r,1))) for i,r in enumerate(rows)]+[(X(i),Y(band(rows[i],0))) for i in reversed(range(len(rows)))]
    coords=lambda points:" ".join(f"{x:.1f},{y:.1f}" for x,y in points)
    el=[f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{label}">']
    for val in (0,25,50,75,100):
        y=Y(val);el.extend([f'<path d="M{left} {y}H{w-15}" stroke="#d9ddd7"/>',f'<text x="2" y="{y+4}">{val}</text>'])
    el.append(f'<polygon points="{coords(polygon)}" fill="#d3eacd" opacity=".72"/>')
    for side,color,dashed in [("before","#73776c",'stroke-dasharray="4 4"'),("after","#14625e","")]:
        el.append(f'<polyline points="{coords([(X(i),Y(metric(r,side,key))) for i,r in enumerate(rows)])}" fill="none" stroke="{color}" stroke-width="2.6" {dashed}/>')
        for i,r in enumerate(rows):
            if len(rows)>10 and i%10!=9:continue
            el.append(f'<circle cx="{X(i)}" cy="{Y(metric(r,side,key))}" r="3" fill="{color}"><title>{r["name"]} · {metric(r,side,key):.1f}</title></circle>')
    for i in range(len(rows)):
        if len(rows)==10 or i==0 or i%10==9:el.append(f'<text x="{X(i)}" y="{h-6}" text-anchor="middle">{i+1}</text>')
    return "".join(el)+"</svg>"
def table():
    lines=[]
    for r in first:
        b,a=r["before"],r["after"]
        both=lambda k:f'{b[k]} → {a[k]}'
        lines.append("<tr>"+"".join(f"<td>{v}</td>" for v in (r["name"],f'{metric(r,"before","score")} → {metric(r,"after","score")}',
            f'{metric(r,"before","rate"):.1f}% → {metric(r,"after","rate"):.1f}%',both("uniqueDecisions"),
            f'{b["meanProvenChoices"]:.2f} → {a["meanProvenChoices"]:.2f}',both("highSteps"),both("longestHighRun"),both("steps"),"达标" if r["eligible"] else "；".join(r["issues"])))+"</tr>")
    return "\n".join(lines)
css="body{max-width:1040px;margin:auto;padding:30px 20px 64px;background:#f7f7f1;color:#202e27;font:16px/1.6 system-ui,sans-serif}h1{font-size:clamp(25px,5vw,40px);margin-bottom:0}h2{margin:28px 0 8px}p{max-width:86ch}svg{width:100%;max-height:240px;display:block}svg text{font:12px system-ui;fill:#46514a}.chart,details{padding:14px;background:white;border:1px solid #d4dbd3;border-radius:8px;margin:12px 0}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap;font-size:14px}td,th{padding:8px;border-bottom:1px solid #d5ddd6;text-align:left}th{background:#e9efe8}summary{cursor:pointer;font-weight:650}a{color:#115c58}small{color:#455349}"
details=[]
for r in first:
    s=r["after"];rates=s["samples"]["holdout"]["strategies"]
    decisions="；".join(f'选取前 {d["step"]}：{d["provedWinning"]}/{d["legal"]} 个已证可通关（未知 {d["unknown"]}）' for d in s["opening"])
    stats="，".join(f'{name} {rates[k]["wins"]}/{rates[k]["runs"]}' for k,name in [("random","随机"),("release-slots","释放槽位"),("remove-pixels","消除像素"),("lookahead","三步前瞻")])
    qs="".join(f'<p>第 {i+1} 列 · '+", ".join(map(str,col))+"</p>" for i,col in enumerate(s["queue"]))
    details.append(f'<details><summary>{escape(r["name"])} · {r["moves"].__len__()} 颗球改变位置</summary><p>{stats}</p><p>{decisions}</p><p>独立复核种子 {s["samples"]["holdout"]["seed"]}，分支覆盖 {s["samples"]["holdout"]["coverage"]:.1%}。</p>{qs}</details>')
charts="".join(f'<section class="chart"><h3>{title}</h3>{plot(first,key,title)}</section>' for title,key in [("V2 难度分","score"),("优先释放槽位胜率（%）","rate")])
html=f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>前十关 · 难度试玩对照</title><style>{css}</style><main><h1>前十关难度对照</h1><p>独立复核 · 五槽 · 无道具及救援。评分使用原 V2 公式。每关每种策略独立复核 1,000 局。策略胜率衡量算法表现，真实玩家体验待试玩。</p><p>灰色虚线为原版，绿色实线为阶段一，浅绿色区域为策划目标。</p>{charts}<h2>逐关复核</h2><div class="scroll"><table><thead><tr><th>动物</th><th>V2</th><th>释放槽位胜率</th><th>唯一决策</th><th>平均可通关选择</th><th>四槽步数</th><th>最长连续高压</th><th>通关步数</th><th>两项目标</th></tr></thead><tbody>{table()}</tbody></table></div><h2>开局与队列</h2>{''.join(details)}<h2>百关位置</h2><p>第 11—100 关沿用原版，图中两条线重合。其目标区间留作后续策划评审。</p>{plot(records,"score","百关 V2 难度")}<p><a href="levels.csv">下载逐关 CSV</a> · <a href="levels.json">查看两组种子、队列、证明及绑定事件 JSON</a></p></main></html>"""
(folder/"curve.html").write_text(html,encoding="utf-8")
