"""Assemble local Stage3.1 evidence from measured game runs."""
from pathlib import Path
import hashlib, html, json, shutil, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

d=Path(sys.argv[1])
root=Path('docs/rc2-stage31')
root.mkdir(parents=True,exist_ok=True)
def read(f): return json.loads(Path(f).read_bytes())
def store(name,v): (root/name).write_text(json.dumps(v,ensure_ascii=False,indent=2),encoding='utf8')
def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def copy(f,to): shutil.copy2(f,root/to)
def font(size): return ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',size)
for k in ['build.log','verify.log','wechat-preview.log','all.log','wechat.log','specific.log','resume.json','animals.json','baseline/baseline.json']:
    copy(d/k,Path(k).name)
copy(d/'proofs/final-levels.json','125-proofs.json')
copy('wechat-minigame/preview-local/preview-info.json','preview-info.json')
copy('wechat-minigame/preview-local/animal-catcher-preview.jpg','preview.jpg')
for mode in ['before','after']:
    shutil.copytree(d/'media'/mode,root/mode,dirs_exist_ok=True)
before=read(root/'before/capture.json');after=read(root/'after/capture.json')
assert not before['errors'] and not after['errors'] and (len(before['enter']),len(before['leave']))==(0,0)
assert len(after['enter'])>=4 and len(after['leave'])>=4
proof=read(root/'125-proofs.json');assert proof['proofsPassed']==125
base=Path('docs/rc2-stage3/evidence')
records=read('wechat-minigame/generated/runtime-campaign.json');prior=read(base/'level-fingerprints.json')
equal=[]
for r,old,p in zip(records,prior,proof['rows'],strict=True):
    h=hashlib.sha256(json.dumps(r,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    assert h==old['after'] and r['fingerprint']==p['fingerprint']==old['fingerprint'] and r['animalId']==old['animal'] and p['proofPassed']
    equal.append({'levelId':r['levelId'],'animalId':r['animalId'],'Stage3':old['after'],'Stage3.1':h})
protected=read(base/'protected-files.json')
for x in protected:
    x['stage31']=digest(Path(x['file']));assert x['stage31']==x['after']
store('protected.json',{'levels':equal,'protected':protected})
runtime=Path('wechat-minigame/dist');files={p.relative_to(runtime).as_posix():digest(p) for p in runtime.rglob('*') if p.is_file() and p.name!='project.private.config.json'}
assert files['game.js']==after['binary']['sha256']==read(root/'verify.log')['gameJsSha256']
stable=read(base/'runtime-sha256.json');assert files.keys()==stable.keys()
differences=[k for k in files if files[k]!=stable[k]];assert differences==['game.js'],differences
store('runtime-sha256.json',files)
previousReceipt=read(base/'preview-info.json')['size']
thisReceipt=read(root/'preview-info.json')['size']
old={p['name']:p['size'] for p in previousReceipt['packages']}
new={p['name']:p['size'] for p in thisReceipt['packages']}
assert new.keys()==old.keys()
import zipfile
with zipfile.ZipFile(d/'baseline/Stage3-production.zip') as z:
    delta=(runtime/'game.js').stat().st_size-z.getinfo('game.js').file_size
for k in new:
    assert new[k]==old[k]+(delta if k in ['TOTAL','main'] else 0),(k,new[k],old[k],delta)
assert read(root/'resume.json')['binary']['sha256']==files['game.js']

compare=['home-390x844-animal-forest-002','energy','rescue']
for key,title in zip(compare,['首页 · 棕熊与森林岛','体力补充 · 当前体力 4/5','失败救援 · 捕捉槽位已满']):
    old=Image.open(root/'before'/(key+'.png'));new=Image.open(root/'after'/(key+'.png'))
    w,h=old.size;out=Image.new('RGB',(w*2+30,h+76),'#f2f4ee')
    draw=ImageDraw.Draw(out);draw.text((10,3),title,font=font(24),fill='#293c41')
    draw.text((10,40),'Stage3',font=font(18),fill='#536366');draw.text((w+20,40),'Stage3.1',font=font(18),fill='#365746')
    out.paste(old,(10,69));out.paste(new,(w+20,69));out.save(root/(key+'-compare.jpg'),quality=92)
# Inspect every recorded frame, including the first and last.
videos={}
for name in ['expand','contract']:
    path=root/'after'/(name+'.mp4')
    raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-vf','scale=48:96','-pix_fmt','rgb24','-f','rawvideo','-'])
    frames=np.frombuffer(raw,dtype=np.uint8).reshape(-1,96,48,3)
    spatial=frames.astype(float).mean(axis=3).std(axis=(1,2))
    assert len(frames)>10 and min(spatial)>7
    videos[name]={'framesDecoded':len(frames),'minSpatialLuminanceStd':round(float(min(spatial)),2),'sha256':digest(path)}
store('movie-check.json',videos)
gaps=read(root/'animals.json')['gaps']
returning=read(root/'resume.json')
assert returning['initial']==5 and returning['afterReload']==4 and returning['numberOfSettlements']==1
specs=[
('游戏圈文字完整','原生游戏圈控件整体高度参与顶部留白，五尺寸模拟截图。'),
('玩法文字完整','独立顶部布局，五尺寸均在 Logo 上方。'),
('设置文字完整','图标和文字共用同一顶部布局。'),
('Logo 与功能区分离','5 个目标尺寸逐项断言，功能区域下沿至 Logo 至少 12 逻辑像素。'),
('岛屿与动物名称分离','五岛使用实际透明轮廓，岛底至名字的保守上边界最小 %.2f 像素。'%gaps['island']),
('收藏数量完整','截图读取真实测试存档中的 1 / 125，数量和主按钮间距另有断言。'),
('五大场景布局','125 只动物、五类岛屿、五个专属动作；真实角色绘制及极端切换检测。'),
('屏幕比例适配','360×640、375×667、390×844、393×852、430×932，使用不同模拟胶囊与底部安全区。'),
('首页进入游戏圆形扩张','生产构建实录，半径递增，已禁用测试宿主的离屏画布。'),
('游戏返回首页圆形收拢','生产构建设置 → 退出确认实录，半径递减；六个来源状态均执行控制器专项。'),
('圆心位于屏幕中心','390×844 采样圆心 (195,422)，半径覆盖最远角点并外扩 2 像素。'),
('无黑屏和白屏','两个实际片段逐帧解码检查，结合圆心和左上角像素采样。'),
('重复点击只创建一个挑战','未通关第 6 关连点两次开始，存档内仅有一个活动挑战。'),
('退出只结算一次','同局确认两次并重启读取，一条退出流水，体力 5 → 4。'),
('前后台恢复','分别在进入与退出过渡期间调用真实注册的微信生命周期处理函数，恢复后可操作。'),
('视频补充体力按钮宽度','弹窗扣除左右内边距后的 75%，高度 34。4/5 实际显示可恢复 1 点。'),
('稍后再说等宽居中','命中区与绘制共用同一矩形，两按钮同宽，均以弹窗中心对齐。'),
('视频救援按钮宽度','弹窗有效宽度的 75%，高度 35；保留视频标识及中心对齐。'),
('救援次级按钮','原有二按钮尺寸和位置算法继续生效，截图可与 Stage3 对照。'),
('广告与奖励','三广告位、六场景及奖励处理文件指纹核对，全量与微信接口回归。'),
('125 关数据','125 个正式关卡记录逐条哈希相同；125 份五槽无道具证明通过。'),
('核心玩法规则','共享引擎和其余受保护文件共 34 个，逐文件字节校验。'),
('既有存档','旧版五关完成／五只收藏的测试存档迁移，第 6 关退出重启后原有收藏仍为五只。'),
('自动化及微信专项','全量 1231/1231、微信 200/200；其中 13 项新增专项。'),
('微信开发者工具编译','微信签发临时预览码并返回实际分包体积；源目录与回执经构建验证。')]
items=[{'id':i,'item':title,'engineering':'通过','mobile':'待真机复验' if i<=20 or i==23 else '工程校验','evidence':note} for i,(title,note) in enumerate(specs,1)]
store('acceptance.json',items)
for f,n in [('all.log',1231),('wechat.log',200),('specific.log',13)]:
    log=(root/f).read_text(encoding='utf-8-sig');assert 'pass '+str(n) in log and 'fail 0' in log and 'skipped 0' in log
intro='基线 a0f6a1b，feature/v100-rc2-commercial-ui，开始时工作区干净。两版各运行正式 game.js，使用 Windows Chrome 微信接口宿主和隔离存档。两轮都关闭离屏画布能力。Stage3 未产生屏幕中心圆形裁剪，Stage3.1 产生了双向裁剪。实体设备此前报告了相同现象，具体机型底层原因仍需真机日志确认。'
limits='本轮未在 iOS 或安卓实体机操作，未播放真实商业广告。原生游戏圈在截图中由微信接口测试宿主按真实位置加载按钮图。前后台测试由宿主触发。模拟器资源、帧数或录屏不能代表手机帧率。建议策划在两端按首页 → 开始捕捉 → 设置 → 退出挑战复验，并检查从通关、救援与最终失败返回。'
rollback='微信开发者工具导入 production 或归档内 wechat-minigame/dist，选择小游戏项目，使用原项目 AppID 编译。原 Stage3 构建备份为 baseline/Stage3-production.zip；异机可从本交付包 release/Stage3-production.zip 还原。另开目录导入备份即可回退预览。源码可从 release/source-history.bundle 克隆，并用 git switch --detach a0f6a1b 取回旧版。'
(root/'验收说明.txt').write_text(intro+'\n\n'+limits+'\n\n'+rollback+'\n\n'+'\n'.join(f"{x['id']:02}　{x['item']}　{x['engineering']}　{x['mobile']}　{x['evidence']}" for x in items),encoding='utf8')
table=''.join('<tr>'+''.join('<td>'+html.escape(str(v))+'</td>' for v in x.values())+'</tr>' for x in items)
comparisons=''.join(f'<a href="{k}-compare.jpg"><img alt="{label}" src="{k}-compare.jpg"></a>' for k,label in zip(compare,['首页','体力补充','失败救援']))
shots=''.join(f'<figure><a href="after/{image.name}"><img loading="lazy" src="after/{image.name}" alt="{image.stem}"></a><figcaption>{image.name.split("-")[1]}</figcaption></figure>' for image in sorted((root/'after').glob('home-*.png')))
sources={'preview.jpg':'微信临时预览码','acceptance.json':'25 项专验结果','protected.json':'受保护文件及 125 关指纹','125-proofs.json':'125 关证明回放','animals.json':'125 只动物动态轮廓','after/capture.json':'实际圆心、半径、颜色和触摸记录','movie-check.json':'录屏逐帧检查','resume.json':'第 6 关退出及重启','specific.log':'13 项新增测试','all.log':'全量回归','wechat.log':'微信专项','wechat-preview.log':'微信编译回执','runtime-sha256.json':'小游戏完整文件哈希'}
links=''.join(f'<li><a href="{k}">{v}</a></li>' for k,v in sources.items())
(root/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stage3.1 · 布局及转场验收</title><style>*{box-sizing:border-box}body{max-width:1160px;margin:auto;padding:clamp(14px,3vw,40px);background:#f7f9f5;color:#293e42;font:16px/1.7 "Microsoft YaHei",sans-serif}h1{line-height:1.25}h2{margin-top:38px}a{color:#176351}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px}.thumbs{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}img,video{width:100%;height:auto;display:block}video{max-height:510px}figure{margin:0}td,th{text-align:left;padding:7px;border-bottom:1px solid #cbd5cc}table{border-collapse:collapse;font-size:14px}.scroll{overflow:auto}ul{columns:2}td:nth-child(4){min-width:90px}</style><h1>RC2 Stage3.1 · 首页、转场与弹窗整改</h1><p>正式微信小游戏已编译，桌面工程回归通过，待策划手机复验。</p><p>'''+intro+'</p><h2>整改前后</h2><div class="grid">'+comparisons+'</div><h2>圆形转场实际操作录屏</h2><div class="grid"><figure><video src="after/expand.mp4" controls preload="metadata"></video><figcaption>首页进入正式挑战</figcaption></figure><figure><video src="after/contract.mp4" controls preload="metadata"></video><figcaption>游戏设置确认退出并返回首页</figcaption></figure></div><h2>五种尺寸及五个场景</h2><div class="thumbs">'+shots+'</div><h2>25 项专项验收</h2><div class="scroll"><table><tr><th>编号</th><th>验收项</th><th>工程结果</th><th>真机状态</th><th>依据</th></tr>'+table+'</table></div><h2>待验证事项</h2><p>'+limits+'</p><h2>导入与回滚</h2><p>'+rollback+'</p><h2>原始记录</h2><ul>'+links+'</ul></html>',encoding='utf8')
print(len(files),'files, protected',len(protected),'levels',len(equal),'real frame checks',videos)
