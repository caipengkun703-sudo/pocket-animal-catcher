"""Build the offline planning review from verified traces, without calling a network service."""
import json, pathlib, gzip, hashlib, csv
root=pathlib.Path(__file__).resolve().parent.parent
def j(p):
    return json.loads((root/p).read_text(encoding='utf-8-sig'))
def percent(p):return f'{p*100:.2f}%'
art=j('audit/art.json')
stats=[];tape=[]; sheet=''; runs=''; perf=''
for n,a in enumerate(art):
    key=a['id'];name=a['name']
    level=j(f'data/{key}.json')
    st=j(f'data/{key}.stats.json')
    pr=j(f'data/{key}.proof.json')
    dec=j(f'analysis/{key}-branches.json')['decisions']
    measured=j(f'trial/evidence/{key}.json')
    assert measured['fingerprint']==pr['fingerprint']==st['fingerprint']
    assert measured['outcome']=='win' and measured['checkedAgainstProof'] and measured['steps']==st['steps']
    assert a['perColor']==st['colors']==st['capacity'] and st['pairs'] in [n,n+1]
    assert all(f['pressure']['allocationOccupancy']<=5 for f in pr['frames'])
    assert all(gr['policies'][i]['runs']==1000 for gr in st['groups'] for i in range(4))
    assert len(set(gr['seed'] for gr in st['groups']))==2
    for gr in st['groups']:
        z=(root/f"analysis/{key}-{gr['group']}.json.gz").read_bytes()
        assert hashlib.sha256(z).hexdigest()==gr['traceSha256']
        ts=json.loads(gzip.decompress(z))['traces']
        for trace,m in zip(ts,gr['policies'],strict=True):
            assert len(trace)==1000 and sum(t['failure']=='none' for t in trace)==m['wins']
            assert sum(t['remaining'] for t in trace)==m['totals']['remaining']
    stats.append(st)
    badges=''.join(f'<i style="background:{x}"></i>' for x in a['palette'])
    dims=f"{a['width']} × {a['height']}"
    sheet+=f'''<article><div><small>{key}　{a['theme']}</small><h2>{name}</h2><div class="colors">{badges}</div><span>{dims}　·　{a['valid']} 格</span><br><span>最小 ΔE₀₀　{a['minDeltaE00']:.2f}</span></div><a href="art/{key}-large.png"><img class="native" src="art/{key}-large.png"></a><a href="art/{key}-hd.png"><img src="art/{key}-hd.png"></a><a href="art/{key}-shadow.png"><img class="shadow" src="art/{key}-shadow.png"></a></article>'''
    ps=st['policies']
    score=st['score'];diff=score-st['target']
    runs+=f'''<tr><td><a href="data/{key}.json">{key}　{name}</a></td><td>{st['target']}</td><td><b>{score}</b> <em class="{'ok' if abs(diff)<=3 else ''}">{diff:+}</em></td><td>{st['balls']} / {st['pairs']}</td><td>{st['steps']}</td>'''+''.join('<td>'+percent(k['winRate'])+'</td>' for k in ps)+f"""<td>{percent(st['uniqueRatio'])}</td></tr>"""
    perf+=f"""<tr><td>{key}</td><td>{measured['geometry']['board']['w']} × {measured['geometry']['board']['h']}</td><td>{measured['geometry']['unit']}</td><td>{measured['initMedianMs']}</td><td>{st['solverMs']:.2f}</td><td>{measured['maxSimultaneousTargets']}</td><td>{measured['parallelP95Ms']}</td><td>{measured['peakPageHeapApprox']/1048576:.2f}</td><td>{measured['elapsedMs']/1000:.2f}</td></tr>"""
    frames=[]
    for k,f in enumerate(pr['frames']):
        assert f['remainingPixels']==sum(x>=0 for x in f['state']['a'])
        frames.append(dict(pix=''.join(str(x) if x>=0 else '.' for x in f['state']['a']),occupancy=f['pressure']['after'],removed=f['removed'],left=f['remainingPixels'],picked=[x['column']+1 for x in f['selected']],next=pr['path'][k]+1 if k<len(pr['path']) else None,choices=dec[k]['counts']['solvable'] if k<len(dec) else 0,legal=dec[k]['legalCount'] if k<len(dec) else 0))
    tape.append(dict(name=name,id=key,w=a['width'],h=a['height'],pal=a['palette'],frames=frames))
assert sum(p['runs'] for s in stats for p in s['policies'])==40000
check=['物种辨识度','像素画质量与辨色','高清图鉴原画','对应剪影','有效像素区间','六色配置','六色容量守恒','队列与编辑器导入','绑定首次激活和双槽选取','原公式评分与目标差异','五槽无道具证明','双种子组四策略模拟','独立试玩及重来','并行吸附与退场','存档和排行榜隔离']
evidence=['三角、七斑、骨板尾刺、瓣足、短前肢逐关辨认','单个连通区域，最小色差均超过 30，需小屏复核','512 × 512，含生成原稿，风格待确认','原画与剪影 alpha 通道逐像素一致','466 / 557 / 684 / 828 / 976','仅六种实色与完全透明像素','逐色像素与球容量一致','编辑器实测导入 PNG 及关卡 JSON，各 5 次','0 / 1 / 2 / 3 / 4 对，证明路径核对','实分与目标偏差 −2 / −3 / −13 / −24 / −40','五条证明终局均 0 像素','每关 8,000 局','网页及微信构建完成桌面回放，手机待测','桌面实测 4 / 5 / 4 / 5 / 5 球，手机待测','内存会话，无托管写入、真实广告或玩家存档写入']
with (root/'验收清单.csv').open('w',encoding='utf-8-sig',newline='') as f:
    o=csv.writer(f);o.writerow(['序号','核验项','本轮依据','S01 三角龙','S02 七星瓢虫','S03 剑龙','S04 兰花螳螂','S05 霸王龙','机型与意见'])
    for n,(c,e) in enumerate(zip(check,evidence),1):o.writerow([n,c,e]+['待人工确认']*5+[''])
html="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>五种动物 · 样例验收手册</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f2e9;color:#173b37;font:15px/1.65 "Microsoft YaHei",system-ui,sans-serif;font-variant-numeric:tabular-nums}main{max-width:1160px;margin:auto}header{display:flex;justify-content:space-between;align-items:center;background:#103e3a;color:#fffbe4;border-radius:0 0 26px 26px;padding:36px;gap:18px;flex-wrap:wrap}small{display:block;font-weight:700;color:#21715b;letter-spacing:1px;font-size:13px}header small{color:#c1dfb7}h1,h2,h3,p{margin:0}h1{font-size:clamp(24px,4vw,39px);margin-top:6px}header p{color:#deede6}h2{font-size:24px;margin-bottom:4px}a{color:#11745d;text-underline-offset:3px}nav{display:flex;gap:12px;flex-wrap:wrap}nav a,button{display:inline-block;padding:10px 16px;background:#ffcb57;border-radius:30px;font-weight:700;color:#123f37;text-decoration:none;font-size:15px;border:0;cursor:pointer}nav a+a{background:white}
section{padding:28px 32px;background:#fffefa;border-radius:24px;margin:18px 0}section p{margin:8px 0}article,.heading{display:grid;grid-template-columns:1.1fr 1.45fr 1fr .9fr;text-align:center;align-items:center;gap:12px}article{border-top:1px solid #d9e2dc;padding:12px 0}article :first-child:not(img),.heading :first-child{text-align:left}article img{display:block;width:100%;height:167px;object-fit:contain}article span{color:#536963;font-size:14px}
article img.native{image-rendering:pixelated;height:149px}article img.shadow{height:132px}.heading{color:#58746a;padding:14px 0 10px;font-weight:bold}
.colors{display:flex;gap:5px;margin:5px 0 11px}.colors i{width:21px;height:17px;border-radius:5px;box-shadow:0 0 0 1px #11223312 inset}
.t{overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap;text-align:right;font-size:14px}td,th{padding:10px 6px;border-bottom:1px solid #e5e9e5}th{color:#54746c}td:first-child,th:first-child{text-align:left}em{background:#ffe8d9;color:#963a11;padding:3px 6px;font-size:12px;font-style:normal;border-radius:6px}.ok{color:#286b46;background:#ddf3da}.callout{background:#fff0ce;border-radius:14px;padding:12px 17px;margin:15px 0}.switch{display:flex;gap:6px;flex-wrap:wrap;margin:15px 0}.switch button{background:#e9f0eb;font-size:14px}.switch button.active{background:#146452;color:white}.proof{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:24px}canvas{width:100%;background:#fbf2df;border-radius:16px}input{width:100%;accent-color:#16735b}.actions{display:flex;gap:8px;align-items:center}.actions button{padding:5px 15px}button:disabled{background:#edece4;color:#9e9e98}#details{min-height:92px}footer{padding:12px 24px 50px;color:#59746b}
@media(max-width:720px){section,header{padding:18px 14px}article{grid-template-columns:1fr 1.2fr;gap:5px}article img,article img.native{height:105px}article img.shadow,.heading{display:none}article a:last-child{display:none}article div:first-child{grid-row:span 2}article span{font-size:12px}.proof{grid-template-columns:1fr;gap:8px}section{border-radius:16px;margin:10px 0}}
</style>
<main><header><div><small>口袋动物捕捉　/　V1.2.0　STAGE 2</small><h1>远古世界与昆虫王国</h1><p>五个独立样例　·　2026 年 12 月 14 日　·　待策划试玩</p></div><nav><a href="index.html">进入试玩 →</a><a href="wx/preview.jpg">微信预览码</a></nav></header>
<section id="gallery"><small>01　美术总览</small><h2>从六色像素到图鉴原画</h2>
<div class="heading"><span>样例与色差</span><span>原生像素 · 等比放大</span><span>图鉴原画</span><span>同轮廓剪影</span></div>@@sheet@@
<p>点击查看单图。5 张原生 PNG 均为 6 个实色和完全透明底，逐图只有 1 个四向连通主体。75 组 CIEDE2000 色差均超过 30。原画与剪影均为 512 × 512，透明度逐像素匹配。</p>
<a href="audit/art.json">美术量测和文件指纹</a>　<a href="audit/editor.json">编辑器实际导入检查</a></section>
<section><small>02　难度校准</small><h2>同一套评分，五种实际表现</h2><div class="t"><table><thead><tr><th>关卡文件</th><th>目标</th><th>V1 实分 / 差</th><th>球 / 绑定对</th><th>步数</th><th>随机</th><th>优先释放</th><th>优先消除</th><th>三步前瞻</th><th>唯一选择</th></tr></thead><tbody>@@runs@@</tbody></table></div>
<p>每关四策略，每种策略两组独立种子各 1,000 局。胜率合并两组，唯一选择比例以证明沿线至少两项合法操作的节点为分母。随机选择在五关均未取胜。</p>
<div class="callout"><b>2 / 5 关落入原评分目标 ±3 分。</b> S03–S05 未达到分数目标。V1 以单条通关路径的压力与分支为主，S05 的三步前瞻胜率只有 2.15%，实分反而低于 S03。即使各项都取宽松上界，S05 最高也只有 78 分。未改公式，未靠增加不可挽回的决策追分。</div>
<p>试玩时请留意 S02 最长连续 14 步唯一选择是否影响容错，S03 → S04 前瞻胜率从 49.45% 降到 9.10% 的难度跳升是否合适，以及 S05 多玩几次后能否找到稳定策略。确认前暂停其余 45 关。</p>
<a href="analysis/REPORT.md">难度、原动物园对照和证明序列</a>　<a href="analysis/simulation.csv">两组模拟数据</a>　<a href="audit/README.md">技术检查与分数上限推导</a></section>
<section><small>03　五槽无道具验证</small><h2>逐步查看已验证的通关路径</h2><p>拖动滑块查看每次操作结算后的盘面。列号从左到右为 1–4。此处只读，独立于实际试玩。</p><div class="switch" id="tabs"></div>
<div class="proof"><canvas width="800" height="510" id="board"></canvas><div><h3 id="counter"></h3><input type="range" id="position" value="0" min="0" aria-label="证明步数"><div id="details"></div><div class="actions"><button id="prev">上一步</button><button id="next">下一步</button><a id="file">完整证明 JSON</a></div></div></div></section>
<section><small>04　性能与保护范围</small><h2>桌面 Chrome 真实计时回放</h2><p>移动视口 390 × 844，DPR 2。每次按可选球操作，保留 180 ms 飞行。时间包含动画，未计入真人思考。并行间隔为并行活动帧的 P95，堆峰值为浏览器采样近似值。</p>
<div class="t"><table><thead><tr><th>样例</th><th>画布 px</th><th>单格 px</th><th>初始化 ms</th><th>求解 ms</th><th>并行峰值</th><th>并行间隔 ms</th><th>JS 堆 MiB</th><th>用时 s</th></tr></thead><tbody>@@perf@@</tbody></table></div>
<p>微信开发者工具已编译独立预览包。iOS 和安卓帧率、温升、触控和读色体验待确认，尤其请在小屏检查 S05 的尾部、前肢和下缘。若难辨，建议先调整横向跨度，再测相同玩法。</p>
<a href="trial/性能报告.md">性能报告</a>　<a href="wx/README.md">手机操作与测量方法</a>　<a href="wx/compile.txt">微信编译记录</a>　<a href="验收清单.csv">下载人工验收清单</a></section>
<footer>正式 125 关、原图鉴、共享引擎和排行榜上限均未修改。样例仅保存在独立目录。<br><a href="audit/baseline.json">保护指纹</a>　<a href="audit/full.txt">全量测试</a>　<a href="audit/wechat.txt">微信专项</a></footer></main>
<script>
const tape=@@tape@@,el=id=>document.getElementById(id),canvas=el("board"),ctx=canvas.getContext('2d'),range=el('position')
let at=0
const buttons=tape.map((s,i)=>{const b=document.createElement('button');b.innerText=s.id+' '+s.name;b.onclick=()=>{at=i;range.value=0;update()};el('tabs').appendChild(b);return b})
function update(){
 let s=tape[at],k=Number(range.value),f=s.frames[k],z=Math.floor(Math.min(750/s.w,464/s.h))
 buttons.forEach((b,i)=>b.classList.toggle('active',i===at))
 range.max=s.frames.length-1;ctx.clearRect(0,0,800,510)
 for(let j=0;j<f.pix.length;j++)if(f.pix[j]!=='.'){
 ctx.fillStyle=s.pal[+f.pix[j]];let x=Math.floor((800-z*s.w)/2)+j%s.w*z,y=Math.floor((510-z*s.h)/2)+Math.floor(j/s.w)*z
 ctx.fillRect(x,y,z,z);ctx.strokeStyle='#735b331f';ctx.strokeRect(x+.5,y+.5,z-1,z-1)
 }
 el('counter').textContent=s.name+'　'+k+' / '+range.max+' 步'
 el('details').innerText=(k?'选择第 '+f.picked.join('、')+' 列，消除 '+f.removed+' 格':'初始盘面')+'\\n剩余 '+f.left+' 格　·　稳定占用 '+f.occupancy+' / 5 槽\\n'+(f.next?'下一步选第 '+f.next+' 列　·　可通关选择 '+f.choices+' / '+f.legal:'全部捕捉完成')
 el('prev').disabled=k===0;el('next').disabled=!f.next;el('file').href='data/'+s.id+'.proof.json'
}
el('next').onclick=()=>{range.stepUp();update()};el('prev').onclick=()=>{range.stepDown();update()};range.oninput=update;update()
</script></html>"""
for key,value in (('sheet',sheet),('runs',runs),('perf',perf),('tape',json.dumps(tape,ensure_ascii=False,separators=(',',':')))):
    html=html.replace('@@'+key+'@@',value)
(root/'review.html').write_text(html,encoding='utf8')

