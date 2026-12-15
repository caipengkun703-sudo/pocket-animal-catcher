from pathlib import Path
import os,hashlib,zipfile,json,csv,shutil,subprocess,re
from html.parser import HTMLParser
from urllib.parse import urlsplit

here=Path(__file__).resolve().parent
base=Path(os.environ.get('ANIMAL_CATCHER_OUTPUT','D:/AnimalCatcher'))
out=base/'v120-stage4.1-art-review'
frozen=base/'animal-catcher-175-v1.2.0-final'
archive=base/'pocket-animal-catcher-v1.2.0-stage4.1-art-review.zip'
old='1026b245d89ddd83ed69e39cc98b3f587cc8b190'
def git(*args):return subprocess.check_output(['git',*args],cwd=here.parents[1]).decode('utf8').strip()
def digest(b):return hashlib.sha256(b).hexdigest()
def sha(p):return digest(p.read_bytes())
def write(p,t):p.write_text(t.strip()+'\n',encoding='utf8')
def files(directory):return sorted(x.relative_to(directory).as_posix() for x in directory.rglob('*') if x.is_file())
def refs():
    class Parser(HTMLParser):
        def handle_starttag(self,tag,attrs):
            for field in ('href','src'):
                if field in dict(attrs):
                    v=urlsplit(dict(attrs)[field])
                    assert not v.scheme and not v.netloc and (out/v.path).exists(),v
    Parser().feed((out/'index.html').read_text(encoding='utf8'))
    for f in re.findall(r'\]\(([^)]+)\)',(out/'README.md').read_text(encoding='utf8')):
        if f!='SHA256SUMS.txt':assert (out/f).exists(),f
if __name__=='__main__':
    assert not archive.exists() and not Path(str(archive)+'.sha256').exists()
    assert not git('status','--porcelain')
    diff=git('diff','--name-only',old,'HEAD').splitlines()
    assert all(p.startswith(('samples/v1320/','samples/v1410/')) for p in diff)
    assert sha(base/'pocket-animal-catcher-v1.2.0-stage3.2-final.zip')=='e6ecd79075575b28a0d162cdeb7afd6875bf4e692d278d9407dab1dfcc5dc601'
    for line in (frozen/'SHA256SUMS.txt').read_text(encoding='utf-8-sig').splitlines():
        assert sha(frozen/line[66:])==line[:64]
    subprocess.run(['python','-X','utf8',str(here/'qa/art_audit.py')],check=True)
    shutil.copyfile(here/'README.md',out/'README.md')
    shutil.copyfile(here/'qa/crosscheck.json',out/'reports/stage32-independent.json')
    write(out/'reports/git.txt',git('branch','--show-current')+'\n'+git('log','--format=%H  %aI  %s',old+'..HEAD')+'\n'+git('diff','--shortstat',old,'HEAD')+'\n'+git('diff','--name-status',old,'HEAD'))
    with (out/'reports/acceptance.csv').open('w',encoding='utf-8-sig',newline='') as v:
        w=csv.writer(v,lineterminator='\n')
        w.writerow(['审阅项','建议操作','策划结论','修改意见'])
        for a,b in [('128 迅猛龙','核对羽冠、尾巴和镰爪'),('149 猛犸象','检查长鼻、双牙与毛发'),('152 蜜蜂','检查翼面、腹纹与锁定轮廓'),('175 光明女神蝶','检查翼型、斑点和青蓝层次'),('史前世界','选恐龙和猛犸象，查看角色与蛋巢、火山位置'),('昆虫王国','选蜜蜂和蝴蝶，查看展翅范围与花朵位置'),('关卡选择','左右切换七类，确认标签、触控和关号'),('动物图鉴','切换分类、滚动列表并查看样例详情'),('解锁结算','检查首次解锁和重复结算'),('首页','检查默认赤狐和集齐后的 175 / 175'),('后续批量制作','明确是否允许进入 Stage4.2')]:
            w.writerow([a,b,'待人工验收',''])
    refs()
    listing=files(out)
    assert 'SHA256SUMS.txt' not in listing
    write(out/'SHA256SUMS.txt','\n'.join(f'{sha(out/f)}  {f}' for f in listing))
    with zipfile.ZipFile(archive,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for f in files(out):z.write(out/f,arcname=f)
    with zipfile.ZipFile(archive) as z:
        assert sorted(z.namelist())==files(out)
        assert z.read('SHA256SUMS.txt')==(out/'SHA256SUMS.txt').read_bytes()
        for line in z.read('SHA256SUMS.txt').decode('utf8').splitlines():
            assert digest(z.read(line[66:]))==line[:64]
    write(Path(str(archive)+'.sha256'),sha(archive)+'  '+archive.name)
    print(len(listing)+1,archive.name,archive.stat().st_size,sha(archive))
