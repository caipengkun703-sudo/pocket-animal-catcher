"""Inventory both directories and compare every shipped animal at its actual decoded RGBA resolution."""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]

def digest(data):
    return hashlib.sha256(data).hexdigest()

def decoded(path):
    with Image.open(path) as image:
        image.load()
        assert image.size==(512,512) and image.format=='PNG',path
        return image.convert('RGBA').tobytes()

def inventory(folder):
    groups=Counter()
    classes=Counter()
    files={}
    for path in sorted(folder.rglob('*')):
        if not path.is_file() or path.name=='project.private.config.json':
            continue
        key=path.relative_to(folder).as_posix()
        files[key]=path.stat().st_size
        group=key.split('/')[0] if key.startswith('gallery') else 'main'
        groups[group]+=files[key]
        kind=('portrait' if key.endswith('-collection.png') else 'silhouette' if key.endswith('-silhouette.png')
              else 'music' if key.endswith('/home.mp3') else 'soundEffects' if key.endswith('.mp3')
              else 'mainJavaScript' if key=='game.js' else 'subpackageJavaScript' if key.endswith('game.js') else 'configuration')
        classes[kind]+=files[key]
    script=(folder/'game.js').read_text('utf8')
    catalogs=[m.group(0) for m in re.finditer(r"JSON\.parse\(('(?:\\.|[^'\\])*')\)",script) if '"fingerprint":' in m[1] and '"categoryId":' in m[1]]
    assert len(catalogs)==1
    embedded=len(catalogs[0].encode('utf8'))
    return dict(files=len(files),bytes=sum(files.values()),groups=dict(groups),resourceBytes=dict(classes),
                embeddedStageCatalogExpressionBytes=embedded,otherMainJavaScriptBytes=classes['mainJavaScript']-embedded,
                gameJsSha256=digest((folder/'game.js').read_bytes()))

def main(before,after,out):
    out.mkdir(parents=True,exist_ok=True)
    first,second=inventory(before),inventory(after)
    catalog=json.loads((ROOT/'assets/cartoon-gallery/catalog.json').read_bytes())['animals']
    rows=[]
    for animal in catalog:
        for role in ['collection','silhouette']:
            name=animal['animalId']+'-'+role+'.png'
            [old]=before.glob('**/'+name)
            [current]=after.glob('**/'+name)
            original=ROOT/'assets/cartoon-gallery'/animal['animalId']/(role+'.png')
            pixels=decoded(original)
            assert decoded(old)==pixels and decoded(current)==pixels,(animal['animalId'],role)
            rows.append(dict(animalId=animal['animalId'],role=role,path=current.relative_to(after).as_posix(),
                             sourceBytes=original.stat().st_size,shippedBytes=current.stat().st_size,
                             rgbaSha256=digest(pixels),pngSha256=digest(current.read_bytes()),differentPixels=0))
    assert len(rows)==200 and len({r['path'] for r in rows})==200
    sounds=[]
    for old in sorted((before/'assets/audio').rglob('*.mp3')):
        key=old.relative_to(before)
        original=old.read_bytes()
        assert (after/key).read_bytes()==original
        sounds.append(dict(path=key.as_posix(),sha256=digest(original),bytes=len(original)))
    assert len(sounds)==18
    report=dict(referencePath=str(before),currentPath=str(after),baseline=first,current=second,
                savedBytes=first['bytes']-second['bytes'],rgbaComparisons=len(rows),
                matchedPixels=512*512*len(rows),pixelDifferences=0,sounds=sounds,images=rows)
    assert report['savedBytes']>0
    (out/'resource-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(json.dumps({k:report[k] for k in ('savedBytes','rgbaComparisons','matchedPixels','pixelDifferences')}))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('baseline',type=Path)
    parser.add_argument('--current',type=Path,default=ROOT/'wechat-minigame/dist')
    parser.add_argument('--output',type=Path,default=ROOT/'docs/v0263/resources')
    args=parser.parse_args()
    main(args.baseline.resolve(),args.current.resolve(),args.output.resolve())
