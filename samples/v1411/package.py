"""Read-only protection checks, reports and delivery archive."""
from hashlib import sha256
from pathlib import Path
import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from verify import verify

source=Path(__file__).resolve().parent
repo=source.parents[1]
baseline='9ead2388f732756b23ed1d9b28cb37bf534ef2de'
root=Path(sys.argv[1] if len(sys.argv)>1 else 'D:/AnimalCatcher')
stable=Path(sys.argv[2] if len(sys.argv)>2 else 'C:/Users/10651/.codex/worktrees/v110-friend-ranking/pocket-animal-catcher')
out=root/'v120-stage4.1-review'
frozen=root/'animal-catcher-210-v1.2.0-final'
reports=out/'reports'
dest=root/'pocket-animal-catcher-v1.2.0-stage4.1-review.zip'
if dest.exists():
    raise FileExistsError(dest)


def run(base,*cmd):
    return subprocess.run(cmd,check=True,cwd=base,stdout=subprocess.PIPE).stdout.decode('utf-8').strip()


def digest(p):
    return sha256(p.read_bytes()).hexdigest()


def load(file):
    return json.loads(file.read_text('utf8'))


def check_files(base, manifest):
    assert all(digest(base/f)==h for f,h in manifest.items()),base
    return {'count':len(manifest),'matches':True}


def dump(file,text):
    file.write_bytes((text.strip()+'\n').encode('utf-8'))


protected=load(frozen/'reports/production.json')
assert run(stable,'git','rev-parse','HEAD')==protected['releaseCommit']
assert run(stable,'git','status','--porcelain')==''
paths=run(repo,'git','diff','--name-only',baseline,'--').splitlines()
untracked=run(repo,'git','ls-files','--others','--exclude-standard').splitlines()
assert all(p.startswith('samples/v1411/') for p in paths+untracked)
assert not untracked,untracked
assert run(repo,'git','status','--porcelain')==''
upload=root/'v110-release/wechat-upload'
original=protected['protected']['release']
assert {p.relative_to(upload).as_posix() for p in upload.rglob('*') if p.is_file()}==set(original)
logs=run(frozen,'node','verify.mjs')
assert 'PASS animal-catcher-210-v1.2.0-final' in logs
dump(reports/'frozen-replay.txt',logs)
guard=dict(source=frozen.name,sha256=digest(frozen/'SHA256SUMS.txt'),repoBase=baseline,
           commit=run(repo,'git','rev-parse','HEAD'),branch=run(repo,'git','branch','--show-current'),changed=paths,
           stableCommit=protected['releaseCommit'],stableStatus='clean',upload=check_files(upload,original),
           workspace={p:check_files(repo/p,src) for p,src in protected['protected']['workspace'].items()},
           historicalSHA256=digest(root/'pocket-animal-catcher-v1.2.0-stage4.1-art-review.zip'))
assert guard['sha256']=='86c59a8a6cdeae1bcab25a16bb9303d4487d7af2815314944bd7d3bd25518b31'
assert guard['historicalSHA256']=='53d3e51e1e3ce81fb9d62af3de0ebafa50fb456db111a2dc1f876d23f26673dd'
dump(reports/'guard.json',json.dumps(guard,ensure_ascii=False,indent=2))
for name in ['index.html','review.html','gallery.js','gallery.css']:
    assert digest(out/name)==digest(source/name)
for name in ['REPORT.md','verify.py','art-spec.md']:
    shutil.copyfile(source/name,(reports if name=='art-spec.md' else out)/name)
ui=load(reports/'preview-check.json')
assert len(ui['logs'])==7 and len(ui['rotated'])==2 and not ui['errors'] and not ui['leaks']
assert ui['cards']==ui['detailCount']==840
for item in ui['shots']:
    assert digest(out/item['file'])==item['sha256']
screen='\n'.join(f"| {a['width']} × {a['height']} | {a['top']} / {a['bottom']} | {len(a['groups'])} 类，每类 3 列 × 10 行 | 通过 |" for a in ui['logs'])
dump(reports/'ui-check.md',f'''# 七类图鉴浏览器验证

本轮以本地 Chrome {ui['browser']} 离线加载交付页。手机使用模拟视口和触摸输入，安全区由测试注入，单位为 CSS 像素。桌面使用鼠标。所有图片均使用本包文件。未做微信开发者工具编译或 iOS、安卓真机测试。

## 竖屏与桌面

| 视口 | 上 / 下安全区 | 图鉴卡片 | 结果 |
|---|---|---|---|
{screen}

每种尺寸都核对七个分类名称、全局关号及类内顺序、进度计数、活动分类标签可见性、三列十行、卡片横向边界、角标和最后一行的可达性。分别打开 4 组样例，切换原画、剪影与像素画，来回切换解锁状态并检查封面和计数。两座浮岛各检查空岛及两只动物的静态叠放、图像加载和进入相应分类。

## 横屏补测

667 × 375 使用零安全区，844 × 390 左右各留 44、底部留 21。保留一行分类与进度，隐藏书本插画。两种尺寸均验证七类切换、每类末行、预览设置再次打开回到顶部、关闭后焦点返回入口，以及第 210 关详情可打开和返回。横屏小高度弹窗支持内部滚动。

## 数据和资源核对

- 在 390 × 844 和 1280 × 900 分别执行全部未解锁和全部解锁，2 × 2 × 210 共 {ui['cards']} 次卡片与详情检查。比对动物名称、图源、文件可解码性、关号和占位标识。134 组有原画的动物分别显示对应剪影与原画。76 组待制作条目始终显式展示像素占位，详情没有解锁按钮。
- X / 30 与 X / 210 按演示集合实时更新。刷新回到 91 / 210。两组完整遍历后 localStorage 与 sessionStorage 均为空。检查过程中未发现交付目录外请求、资源加载错误或脚本异常。
- [38 张截图索引及摘要](preview-check.json) 和 [屏幕预览](../previews/index.html) 可复核细节。另附基于截图排版的四组卡片与详情合览。

## 保护检查

Stage3.4 的 2,202 份文件通过原包校验。冻结验证工具重新完成 210 关五槽复演。对照冻结记录中的 64 份游戏与引擎文件、320 份 V1.1.0 上传文件，均匹配。V1.1.0 稳定工程仍为干净状态。开发分支改动只在 samples/v1411 目录，提交 {guard['commit']}。

[逐项保护记录](guard.json) · [复演输出](frozen-replay.txt) · [图鉴技术校验](assets.md)
''')
assert len(list((out/'art/animals').glob('*.png')))==268
assert len(list((out/'art/pixels').glob('*.png')))==210
manifest=out/'SHA256SUMS.txt'
files=sorted(p for p in out.rglob('*') if p.is_file() and p!=manifest)
dump(manifest,'\n'.join(digest(p)+'  '+p.relative_to(out).as_posix() for p in files))
assert verify(out.resolve())==len(files)
for f in out.rglob('*.md'):
    for path in re.findall(r'\]\(([^)]+)\)',f.read_text('utf8')):
        assert (f.parent/path).is_file(),(f,path)
with tempfile.TemporaryDirectory(dir=root,prefix='review-stage41-') as temp:
    staged=Path(temp)/dest.name
    with zipfile.ZipFile(staged,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for p in files+[manifest]:
            z.write(p,p.relative_to(out).as_posix())
    with zipfile.ZipFile(staged) as z:
        assert z.testzip() is None and len(z.namelist())==len(files)+1
        check=Path(temp)/'extract'
        z.extractall(check)
        assert digest(check/'SHA256SUMS.txt')==digest(manifest)
        print(run(check,sys.executable,'-X','utf8','verify.py'))
    staged.rename(dest)
dump(Path(str(dest)+'.sha256'),digest(dest)+'  '+dest.name)
print(dest,len(files)+1,dest.stat().st_size,digest(dest))
