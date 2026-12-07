"""Write the prototype art inventory and origin links from the actual files on disk."""
from pathlib import Path
from collections import defaultdict
import hashlib
import json
from PIL import Image

root=Path(__file__).resolve().parents[1]
base=json.loads((root/'evidence/baseline.json').read_text('utf8'))
animals={a['id']:a for a in base['resources']}
roles={
    'chick':'head torso crest eyes beak wing foot tail cube',
    'props':'undo extra grab net', 'feedback':'ribbon lifering heart open-album',
    'ui':'bolt club book settings map album', 'shells':'closed opened base rescuebase',
    'logo':'logo', 'sky':'sky', 'island':'island'
}
roles={name:atlas for atlas,names in roles.items() for name in names.split()}
entries=[]
for directory in ['art','assets','design']:
    for path in sorted((root/directory).rglob('*')):
        if not path.is_file() or path.suffix=='.html': continue
        rel=path.relative_to(root).as_posix()
        name=path.stem
        rec={'file':rel,'format':path.suffix[1:].upper(),'bytes':path.stat().st_size,
             'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
        if path.suffix in ['.png','.webp','.jpg']:
            with Image.open(path) as im: rec.update(width=im.width,height=im.height)
        elif path.suffix=='.mp4':
            import subprocess
            meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,duration','-of','json',str(path)]))
            stream=meta['streams'][0];rec.update(width=stream['width'],height=stream['height'],seconds=float(stream['duration']))
        if directory=='design':
            group='评审画面与录屏'
            origin='浏览器实拍，见 evidence/prototype-tests.json'
            if name.startswith('compare-'): origin='同视口实拍合成，见 evidence/old-'+name.removeprefix('compare-')+'.png 和 design/'+name.removeprefix('compare-')+'.png'
            elif name=='screens-overview': origin='十个独立实拍画面拼版，见 tools/review-boards.py'
        elif 'masters' in path.parts:
            group='美术母版'
            origin='本次原创生成的独立 PNG 源图' if name!='chick-assembled-1024' else 'art/masters/chick.png 分层装配与透明导出'
        elif 'layers' in path.parts:
            group='小鸡动画分层';origin='art/masters/chick.png 裁切' if name!='shadow' else '独立绘制的软接触阴影'
        elif 'gallery' in path.parts:
            group='既有图鉴展示图'
            aid=name.removesuffix('-locked')
            src=animals[aid]['files'][int(name.endswith('-locked'))]
            origin='v1.0.0/'+src['path'];rec.update(animalId=aid,sourceSha256=src['sha256'])
        elif 'audio' in path.parts:
            group='既有音频'
            origin='v1.0.0/wechat-minigame/dist/assets/audio/'+('' if name=='home' else 'sfx/')+path.name
        else:
            group='新美术运行纹理'
            if name=='shadow': origin='art/layers/shadow.png'
            elif name=='chick-assembled': origin='art/masters/chick-assembled-1024.png'
            else: origin='art/masters/'+roles[name.rstrip('0123456789')]+'.png'
        rec.update(group=group,source=origin)
        entries.append(rec)
totals=defaultdict(lambda:{'files':0,'bytes':0})
for row in entries:
    total=totals[row['group']]
    total['files']+=1
    total['bytes']+=row['bytes']
pages=[p for p in root.iterdir() if p.suffix in ('.html','.css','.js')]
codeBytes=sum(p.stat().st_size for p in pages)
runtime=codeBytes+sum(row['bytes'] for row in entries if row['file'].startswith('assets/'))
(root/'evidence/assets.json').write_text(json.dumps({'groups':totals,'prototypeCodeBytes':codeBytes,'fullRuntimeBytesIncludingSamples':runtime,'files':entries},indent=2,ensure_ascii=False)+'\n',encoding='utf8')
print(json.dumps({'groups':totals,'codeBytes':codeBytes,'runtime':runtime},ensure_ascii=False))
