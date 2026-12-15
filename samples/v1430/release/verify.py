"""Independent, read-only integrity checks of the complete Stage4.3 directory."""
import hashlib, json, sys, subprocess
from pathlib import Path

root = Path(__file__).resolve().parent
base = root / 'animal-catcher-210-art-v1.2.0-final'
manifest = root / 'SHA256SUMS.txt'


def read(path):
    return json.loads(path.read_text('utf8'))


def check(condition, note):
    if not condition:
        raise ValueError(str(note))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(only_hash=False):
    paths = {}
    for line in manifest.read_text('utf8').splitlines():
        digest, name = line.split('  ', 1)
        path = root / name
        check(name not in paths and root in path.resolve().parents, name)
        check(sha(path) == digest, name)
        paths[name] = digest
    check(paths[base.name+'/SHA256SUMS.txt']=='9bcd31fc19baa5f271ecedaa4c8ff654a3d76735a2f7300729d0e1aac9b1c663','baseline digest')
    check({p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file() and p != manifest}==set(paths),'file set')
    print('SHA-256 matched',len(paths))
    if only_hash:
        return
    from PIL import Image
    subprocess.run([sys.executable,'-B','-X','utf8',str(base/'verify.py')],check=True)
    def alpha(p, expected_size):
        with Image.open(p) as im:
            im.load()
            check('A' in im.getbands() and im.size==expected_size, p)
            return hashlib.sha256(im.getchannel('A').tobytes()).hexdigest()
    source=read(base/'art/manifest.json')
    data=json.loads((root/'app/data.js').read_text('utf8').split('=',1)[1])
    cats={a['animalId']:a for a in data['animals']}
    ref={(x['id'],x['kind']):x for x in read(root/'reports/runtime.json')['images']}
    thumb={(x['id'],x['kind']):x for x in read(root/'reports/thumbs.json')}
    check(len(ref)==427 and len(thumb)==420 and len(cats)==210==len(data['animals']),'catalog size')
    for a in source['animals']:
        row=cats[a['animalId']]
        check([a[k] for k in ['levelId','name','category','categoryOrder','displayOrder']]==[row[k] for k in ['levelId','name','group','pos','n']],a['id'])
        masks=[]
        for k,small in [('hd','card'),('shadow','lockedCard')]:
            img=ref[a['id'],k]
            card=thumb[a['id'],k]
            check(img['file']==row[k] and card['file']==row[small],a['id'])
            for m in [img,card]:
                check(m['sourceHash']==a[k]['sha256'] and paths[m['file']]==m['sha256'],a['id'])
            check(alpha(root/row[k],(512,512))==a[k]['alphaSha256'],row[k])
            masks.append(alpha(root/row[small],(208,208)))
        check(masks[0]==masks[1],a['id'])
    check(len(data['groups'])==7,'scene count')
    for g in source['scenes']:
        img=ref[g['id'],'island']
        raw=g['render']
        name=next(row['island'] for row in data['groups'] if row['id']==g['id'])
        check(img['file']==name and paths[name]==img['sha256'] and img['sourceHash']==raw['sha256'],name)
        size=(raw['width'],raw['height'])
        check(alpha(root/name,size)==alpha(base/raw['file'],size),name)
    print('Verified 210 catalog entries, 427 runtime images and 420 card images.')


if __name__=='__main__':
    verify('--hash-only' in sys.argv)
