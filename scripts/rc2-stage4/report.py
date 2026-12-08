"""Generate a standalone acceptance packet from the recorded Stage4 runs."""
from pathlib import Path
import collections, datetime, hashlib, html, json, re, shutil, subprocess, sys

root = Path(sys.argv[1]).resolve()
project = Path('wechat-minigame')
base = json.loads((root/'baseline.json').read_bytes())
def get(name):
    return json.loads((root/name).read_bytes())
def write(name, obj):
    (root/name).write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding='utf8')
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def git(*args):
    return subprocess.check_output(['git',*args], encoding='utf8').strip()
def link(path, label):
    return '<a href="'+html.escape(path,quote=True)+'">'+html.escape(label)+'</a>'
def table(head, rows):
    return '<table><thead><tr>'+''.join('<th>'+html.escape(str(h))+'</th>' for h in head)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+html.escape(str(v))+'</td>' for v in r)+'</tr>' for r in rows)+'</tbody></table>'
def logs(name):
    s=(root/'logs'/(name+'.log')).read_text('utf-8-sig')
    result={k:int(re.findall(r'ℹ '+k+r' (\d+)',s)[-1]) for k in ['tests','pass','fail','skipped']}
    assert result['tests']==result['pass'] and result['skipped']==result['fail']==0
    return result
full,wx=logs('all'),logs('wechat')
proof=get('proofs/final-levels.json')
assert proof['rows']==json.loads(Path('docs/rc2-stage31/125-proofs.json').read_bytes())['rows']
campaign=json.loads((project/'generated/runtime-campaign.json').read_bytes())
level_rows=[]
for current,prior,replay in zip(campaign,base['protected']['levels'],proof['rows'],strict=True):
    h=hashlib.sha256(json.dumps(current,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    assert h==prior['Stage3.1'] and current['fingerprint']==replay['fingerprint'] and replay['proofPassed']
    assert current['levelId']==replay['levelId'] and current['animalId']==replay['animalId'] and replay['capacity']==replay['pixels']
    level_rows.append({'order':replay['order'],'level':current['levelId'],'animal':current['animalId'],'before':h,'after':h,'proof':replay['proofSha256'],'steps':replay['pathLength']})
protected=[]
for f in base['protected']['protected']:
    actual=digest(Path(f['file']));assert actual==f['stage31'];protected.append({'file':f['file'],'sha256':actual})
write('fingerprints.json',{'baseline':base['head'],'levels':level_rows,'protected':protected})
runtime={p.relative_to(project/'dist').as_posix():digest(p) for p in (project/'dist').rglob('*') if p.is_file() and p.name!='project.private.config.json'}
write('runtime-sha256.json',runtime)
old=json.loads(Path('docs/rc2-stage31/runtime-sha256.json').read_bytes())
assert set(old)-set(runtime)=={'assets/rc2/club.webp.bin'} and not(set(runtime)-set(old))
assert [k for k in runtime if old[k]!=runtime[k]]==['game.js']
duplicates=collections.defaultdict(list)
for k,v in runtime.items(): duplicates[v].append(k)
assert all(all(re.fullmatch(r'gallery\d+/game.js',p) for p in paths) for paths in duplicates.values() if len(paths)>1)
receipt=json.loads((project/'preview-local/preview-info.json').read_bytes())['size']
shutil.copy2(project/'preview-local/preview-info.json',root/'preview-info.json')
shutil.copy2(project/'preview-local/animal-catcher-preview.jpg',root/'preview.jpg')
rows=receipt['packages'];main=next(r['size'] for r in rows if r['name']=='main')
assert main<=4*2**20 and receipt['total']<=30*2**20
before=base['size']['total']
cost=collections.Counter()
for k in runtime:
    size=(project/'dist'/k).stat().st_size
    group='图鉴立绘' if '-collection.' in k else '图鉴剪影' if '-silhouette.' in k else '音频' if '/audio/' in k else 'UI及角色纹理' if k.startswith('assets/') else '主程序及内嵌关卡' if k=='game.js' else '工程配置及分包入口'
    cost[group]+=size
packages={'wechatPreview':receipt,'baselineTotal':before,'difference':receipt['total']-before,'officialLimitMiB':[4,30],'source':'https://developers.weixin.qq.com/minigame/dev/guide/base-ability/subPackage/useSubPackage.html','diskBytesByRole':dict(cost),'previousFiles':len(old),'currentFiles':len(runtime),'gameJsSHA256':runtime['game.js'],'duplicateGroups':[v for v in duplicates.values() if len(v)>1]}
write('packages.json',packages)
groups=get('test-groups.json')
media=get('screens/after/record.json');layouts=get('layout/capture.json');motion=get('animals.json')
upgrade=get('upgrade-profiles.json');ad=get('ad-lifecycle.json');interaction=get('ads/interaction.json')
battle=get('battle-perf.json');idle=get('perf-idle.json');loops=get('perf-loops.json')
end=get('endpoints.json');practice=get('practice-browser/report.json');screens=get('screen-play/screen-play.json')
for rep in [media,layouts,ad,interaction,battle,idle,loops,end,practice,screens,get('resume.json')]:
    assert not rep['errors'] and rep['binary']['sha256']==runtime['game.js']
for rep in [ad,interaction,battle,end,practice,screens]: assert rep['passed']
assert len(screens['rows'])==15 and len(ad['cases'])==6 and len(upgrade['fixtures'])==9 and len({(r['width'],r['height']) for r in layouts['sizes']})==5
assert idle['sections']['idle5minutes']['elapsedMs']>=300000
metrics=[]
for rep in [idle,loops]:
    for title,section in rep['sections'].items():
        metrics.append([title,round(section['elapsedMs']/1000,1),round(section['scheduledPaintsPerSecond'],1),round(section['frameGapP95Ms'],1),section['gapsOver100ms']])
for c in battle['cases']:
    metrics.append([c['title'],round(c['duration']/1000,1),round(c['paintHz'],1),round(c['gapP95'],1),c['gaps100']])
cr=idle['cold'];heap=loops['heap']
scenes={'revive':'失败救援','energy':'体力补充','undo':'撤回','extra':'增加槽位','grab':'随手拿','net':'捕捉网'}
paths=['logs/bindings.log','logs/capture.log','logs/ads.log','logs/saves.log','logs/visuals.log','logs/audio.log','logs/practice.log','logs/resources.log']
modules=[
 ['001','125关',str(proof['proofsPassed'])+'/125 重放，125 项容量匹配。实际点击第100关结算的下一关进入 zoo-001，第125关显示全关完成。','fingerprints.json、proofs/final-levels.json、endpoints.json'],
 ['002','核心玩法','五槽及六槽各注入 2,000 次满槽选择；逐帧检查飞行像素唯一、完成后恢复槽位。普通与救援区在实际画布上同时飞行。','logs/capture.log、logs/bindings.log、battle-perf.json'],
 ['003','六种广告','六个入口逐一验证完整、提前关闭、加载失败、播放失败、无填充、重复触摸、重复关闭、后台往返、声音恢复、游戏恢复。各场景均使用离线 SDK 替身。','ad-lifecycle.json、ads/interaction.json、logs/ads.log'],
 ['004','存档及体力','9 份隔离存档对照。包含过百关旧存档及第121关中途快照。核对当前挑战、原画关联、库存、体力、广告次数和开关。','upgrade-profiles.json、resume.json、logs/saves.log'],
 ['005','正式UI','十种页面实拍；首页原画、五岛及转场运行时取样，图鉴及详情保留真实资源。','screens/after/record.json、animals.json、layout/capture.json'],
 ['006','屏幕适配','五种逻辑尺寸，含胶囊与底部安全区；各尺寸实点横画布、竖画布、六槽加救援，验证落点 ID，逐项检查控件边界。','screen-play/screen-play.json、layout/capture.json'],
 ['007','性能','5 分钟待机、30 次切换、30 次进出、10 次前后台；高密度关及双区域飞行单独测量。手机 GPU、全进程内存及真实视频覆盖层需设备采样。','perf-idle.json、perf-loops.json、battle-perf.json'],
 ['008','资源','剔除未引用的游戏圈纹理，清理旧版构建遗留文件。独立核对允许文件清单、所有玩家文件 SHA-256 和微信签发的分包体积。','runtime-sha256.json、packages.json、logs/verify.log'],
 ['009','音频和生命周期','六个场景返回后读取浏览器媒体 playing 事件，验证音乐和操作音效；另验证开关、离场、恢复及试玩录影音轨。','ad-lifecycle.json、practice-browser/report.json、logs/audio.log'],
 ['010','独立试玩','使用正式构建执行首次进入、完整通关、第1关衔接、跳过、书本重玩和老玩家分流；前后核对正式资产。','practice-browser/report.json、logs/practice.log'],
 ['011','全量及微信专项',f"全量 {full['pass']}/{full['tests']}，微信专项 {wx['pass']}/{wx['tests']}，各模块单独留存日志。",'logs/all.log、logs/wechat.log、test-groups.json']]
write('acceptance.json',{'status':'待真机综合验收','modules':modules,'all':full,'wechat':wx,'baseline':base['head'],'groupsOverlap':True,'realAdsThisRound':False,'phoneTestThisRound':False})
style='body{max-width:1080px;margin:40px auto;padding:0 20px;color:#233b34;font:16px/1.65 "Microsoft YaHei",sans-serif}h1,h2{color:#1e5946;line-height:1.3}h2{margin-top:32px}a{color:#125d79}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:7px 10px;text-align:left;vertical-align:top;border-bottom:1px solid #d6dfdb}th{background:#eef5f1}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px}.gallery img{width:100%;height:auto}figure{margin:0}code{overflow-wrap:anywhere}'
def page(name,title,content):
    (root/name).write_text('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>'+style+'</style><h1>'+title+'</h1>'+content+'</html>',encoding='utf8')
device_steps=[
 ('环境与旧存档','记录机型、系统、微信版本、体验构建和使用的旧存档；打开前记录体力、库存、收藏及当前关。','进入后与原读数一致，离线恢复符合10分钟/点。'),
 ('体力视频','体力不足时主动打开视频入口，记录观看前后体力和当日次数。','完整观看增加最多2点且不超过5点；提前关闭及无填充保持原值。'),
 ('救援视频','槽位占满进入可救援状态，主动选择视频；返回后选取合法球。','完整观看开启两个救援槽，普通区与救援区均可吸附；每局仅一次。'),
 ('撤回视频','正式关先合法选球，在撤回库存为零时点击看视频。','直接拉起视频；完整后撤回一次。无可撤回操作时入口禁用。'),
 ('增加槽位视频','本局尚未扩槽且库存为零时主动点击。','完整后显示六槽，一局仅一次；无重复播放及奖励。'),
 ('随手拿视频','存在非队首合法目标且库存为零时主动点击。','完整后进入目标选择，点击合法目标才消耗一次。'),
 ('捕捉网视频','存在符合条件的像素，库存为零时主动点击。','完整后正常消除；状态变化时一次机会保存在库存。'),
 ('广告及前后台','在自然测试机会记录提前关闭、无网、无填充、返回桌面再回游戏、看完后立即重开。','失败或提前关闭不发奖。音乐和音效按用户开关恢复，库存和挑战结算仅一次。'),
 ('动画及安全区','连续点球并进出首页，检查横竖画布、六槽及救援，点顶部游戏圈再返回。','半径展开和收拢完整，像素抵达对应球，按钮不被胶囊或底部遮挡。'),
 ('稳定性及结算','冷启动，首页待机5分钟，切动物及进出关卡各30次，再玩一局并重开。记录帧率、内存与系统中断。','无持续性卡顿或资源增长。失败扣体力符合保护规则，旧收藏及道具完整。')]
for device in ['iOS','安卓']:
    page(device+'.html',device+' 真机验收记录','<p>状态：待实测。记录机型、系统、微信版本、预览时间、广告场景、结果及截图编号。广告只在玩家主动选择时播放，遇到无填充时如实记录。</p>'+table(['项目','实际操作','预期','本轮结果'],[r+('待验证',) for r in device_steps]))
page('性能.html','性能实测','<p>环境为 '+html.escape(idle['cpu'].strip())+'、Windows '+idle['os']+'、Chrome '+idle['browser']+'。执行生产 game.js，微信接口在本机离线提供。绘制频率统计实际有绘制的动画回调；帧间隔包含按需休眠。像素可见帧率、手机 GPU 与系统总内存待真机测量。</p>'+table(['场景','采样秒','画布绘制/秒','间隔P95（毫秒）','间隔超过100ms次数'],metrics)+
 '<p>从新建本地页面计时，首页按钮首次绘制 %.1f 毫秒，首纹理 %.1f 毫秒，至少8项资源加载就绪 %.1f 毫秒。图片读取至浏览器 load 回调包含文件读取、解码和事件调度；30 次进出组 P95 %.1f 毫秒。</p>'%(cr['firstHomeMs'],cr['firstTextureMs'],cr['visibleAssetsAtLeast8Ms'],loops['decode']['p95Ms'])+
 table(['采样点','JS 已用 MiB','渲染 RAF 待执行数','计时器（周期/单次）','图像缓存项'],[[v['label'],round(v['used']/2**20,2),v['pendingRAF'],str(v['intervals'])+'/'+str(v['timeouts']),v['cache']] for v in heap if v['gc']])+
 '<p>五分钟首页运行包含小鸡品牌角色的周期特色动作；五种品牌角色的独立实绘检查每只另取47帧。完整飞行动画运行期间的采样见 battle-perf.json 中 particleHz、particlePaints 与 multiColorFrames。</p><p>5分钟内抽样的最大 JS 堆 %.2f MiB，30次进出组检查点最大 %.2f MiB。压力记录器也保留帧时间和触摸记录。每次重开均创建实际挑战结算记录；两项因素都会增加堆读数。单次试验不足以排除真机泄漏。转场组含静止页面等待操作的间隔；详见原始时序。</p>'%(max(v['used'] for v in idle['heap'])/2**20,max(v['used'] for v in heap)/2**20)+
 '<p>六个场景均实测遮罩关闭、回前台、音频播放及触控恢复，具体时序见 '+link('ad-lifecycle.json','广告返回记录')+'。设备实播及主观听感待测。</p>')
page('包体.html','包体与资源','<p>微信开发者工具预览回执。按 1 MiB = 1,048,576 字节换算。主包限制 4 MiB，主包加各分包合计 30 MiB；本项目有 10 个普通分包。</p>'+
 table(['微信包名','字节','MiB'],[[v['name'],v['size'],round(v['size']/2**20,3)] for v in rows])+
 '<p>与 Stage3.1 同口径，总量减少 '+str(before-receipt['total'])+' 字节。剩余总预算 '+str(30*2**20-receipt['total'])+' 字节。原 318 个文件现为 '+str(len(runtime))+' 个，仅变更主程序和移除多余纹理。每种正式图鉴立绘及剪影保留原文件字节，普通分包使用相同内容的必需入口脚本。</p>'+table(['本地磁盘分类','字节'],sorted(cost.items()))+
 '<p>'+link(packages['source'],'微信开放文档 · 使用分包加载')+'　'+link('preview-info.json','微信编译回执')+'</p>')
gallery=''.join('<figure>'+link('screens/after/'+s['name']+'.png',s['name'])+'<img loading="lazy" alt="" src="screens/after/'+s['name']+'.png"></figure>' for s in media['screens'])
page('界面.html','页面与动画','<p>下列截图及录屏均由当前候选构建在 Windows Chrome 的离线微信接口环境中执行得到。五个屏幕尺寸的胶囊与安全区参数详见布局采样。</p><div class="gallery">'+gallery+'</div><p>'+link('layout/expand.mp4','圆形展开')+'　'+link('layout/contract.mp4','圆形收拢')+'　'+link('screens/after/multi-capture.mp4','多球并行实录')+'</p>'+table(['宽','高','动物','分类'],[[v['width'],v['height'],v['animal'],v['category']] for v in layouts['sizes']])+'<p>'+link('screen-play/screen-play.json','15组关内尺寸、坐标及实际点击记录')+'　'+link('animals.json','125种动物、五岛及特色动作边界')+'</p>')
page('广告.html','六种激励视频','<p>六个入口使用正式 ID；测试只在隔离宿主中驱动微信接口回调。批量测试未请求真实广告。逐场景的音乐复播及后续触控记录见下方链接。</p>'+table(['场景','广告位','触摸次数','拉起次数','完整观看入账数'],[[scenes[c['scene']],base['video'][c['scene']],c['rapidTaps'],c['nativeShows'],c['rewardCount']] for c in ad['cases']])+'<p>'+link('ad-lifecycle.json','逐次前后台与音频事件')+'　'+link('logs/new-tests.log','各场景提前关闭、加载失败、展示失败和无填充')+'　'+link('ads/interaction.json','零库存直接使用、持久化及混合吸附')+'</p><p>'+ '　'.join(link('ads/tool-'+k+'.mp4',scenes[k]+'操作录屏') for k in ['undo','extra','grab','net'])+'</p>')
page('旧存档.html','存档及体力','<p>以独立 Map 复制旧稳定版本游戏会话，冻结同一时钟重新打开；既有100关和第121关途中存档另取自研发归档。对照完成列表、原画映射、挑战棋盘摘要、设置、体力、道具、广告次数与流水。</p>'+table(['旧档样本','已完成关数','动物数','体力','次数流水','升级一致'],[[f['profile'],len(f['expected']['completed']),len(f['expected']['collected']),f['expected']['energy'],f['expected']['adDays'],f['equal']] for f in upgrade['fixtures']])+'<p>'+link('upgrade-profiles.json','9份快照摘要及字段实值')+'　'+link('resume.json','退出、重启及结算记录')+'　'+link('logs/saves.log','离线恢复及存档测试日志')+'</p>')
page('测试.html','全量与分模块结果',table(['范围','执行','通过','失败','跳过'],[['基线全量',*logs('baseline-all').values()],['基线微信',*logs('baseline-wechat').values()],['候选全量',*full.values()],['候选微信',*wx.values()]]+[[g['module'],g['tests'],g['passed'],g['failed'],g['skipped']] for g in groups])+'<p>微信专项和分类复跑与全量存在交集。新增 24 项广告异常测试，2 项高频点击压力测试。各分类独立日志见 logs/；测试文件列表见 '+link('test-groups.json','模块索引')+'。</p><p>'+link('proofs/final-levels.json','125关逐步证明')+'　'+link('fingerprints.json','关卡及核心文件 SHA-256')+'　'+link('endpoints.json','第100及125关真实界面结算')+'　'+link('practice-browser/first-capture.mp4','试玩关实录，含声音')+'</p>')
page('缺陷与回滚.html','缺陷、上线阻塞与回滚','<h2>已修复</h2><p>救援视频的长按连点压力用例复现了同一组触摸拉起两次视频。第一次视频打开后，画布下层取消按钮仍可接收残余触摸。已将原生视频遮罩可见期间的画布业务操作锁住，系统关闭回调和加载阶段主动取消均保留。修复前有两次 show，修复后六个场景各一次 show、一次入账。</p><p>移除只在美术源目录保留的另一份游戏圈纹理。修复前增量构建会残留旧文件，构建白名单检查失败。产物构建现在清理该路径与旧未封装路径，原官方原生游戏圈按钮图片仍在包内。</p><h2>测试工具修订</h2><p>早期 V0.30.1 审计脚本比较的是 V0.30.0 的录制坐标，7关的演出统计与当前几何不同。保留原始失败日志，另以冻结的 Stage3.1 逐关记录作完整相等断言。历史试玩/道具桌面脚本更新了已验收页面文案匹配及转场等待，并保留胜负、资产和音效断言。</p><h2>待验及发布前核对</h2><p>本轮已执行测试中未留有已确认的 P0、P1 或需接受的 P2。iOS、安卓综合回归、真实广告、系统音频中断及长时间设备测量待策划实测。微信开发者工具编译与临时预览签发已完成。平台资料、隐私指引、备案、素材权利状态及后台流量主设置由运营对正式版本复核。Stage3.1 六项真机通过记录沿用为历史资料。</p><h2>回滚</h2><p>保留当前设备存档。退出开发者工具项目后，将交付包内 release/stage31-rollback.zip 解压到独立空目录，选其中含 project.config.json 的目录重新导入。源代码可用 git clone release/source-history.bundle recovered 恢复，在新副本中用 git switch --detach '+base['head']+' 切回稳定提交。用 baseline.json 与文件哈希比对；先复验旧档和关键入口。任何平台版本切换另需策划授权。</p>')
linklist=[('测试.html','自动化、微信专项及125关'),('界面.html','正式页面、动画与屏幕适配'),('旧存档.html','旧存档及体力'),('广告.html','六种广告及四种道具录屏'),('性能.html','桌面实测性能与内存'),('包体.html','主包、分包及余量'),('iOS.html','iOS验收记录表'),('安卓.html','安卓验收记录表'),('缺陷与回滚.html','修复、待验与回滚'),('preview.jpg','微信临时预览码')]
page('index.html','口袋动物捕捉 · V1.0.0 RC2','<p><b>待真机综合验收的发布候选构建</b>。十种正式页面、125关证明和六场景本地广告流程已执行。真实激励视频及本轮 iOS、安卓结果待补。</p><p>'+ '　'.join(link(k,v) for k,v in linklist)+'</p>'+table(['专项','范围','结果','证据路径'],modules)+'<h2>导入</h2><p>本机选择 '+html.escape(str(root/'production'))+'；交付包解压后选择 wechat-minigame/dist。版本 1.0.0，完整提交及标签见 release/git-history.txt。</p>')
print('Evidence verified: 125 proofs,',len(runtime),'runtime files;',full['pass'],'tests;',wx['pass'],'WeChat;',receipt['total'],'receipt bytes')
