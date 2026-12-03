"""Validate the recorded screenshot hashes and prepare unscaled side-by-side comparisons."""
from hashlib import sha256
from pathlib import Path
import json
import sys

from PIL import Image, ImageDraw, ImageFont

qa = Path('docs/v0263.1/supplement/ui')
platforms = {'web': '网页版', 'wechat': '微信小游戏 Canvas'}
screen_names = {'home': '首页', 'loss': '最终失败弹窗'}
records = []
comparisons = []


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


for platform, name in platforms.items():
    for width in (320, 390, 430):
        pair = []
        for version in ('before', 'after'):
            record_path = qa / version / f'{platform}-{width}.json'
            record = json.loads(record_path.read_text(encoding='utf-8-sig'))
            assert record['passed'] and not record['errors']
            assert record['level'] == 'expert-animal-forest-012'
            assert len(record['images']) == 3
            for im in record['images']:
                path = record_path.parent / im['name']
                with Image.open(path) as png:
                    assert png.size == (width, record['size']['height'])
                    png.load()
                assert digest(path) == im['sha256']
            pair.append(record)
        before, after = pair
        header_keys = ('header',) if platform == 'wechat' else ('energy', 'rules', 'settings')
        for key in header_keys:
            assert before['home'][key] == after['home'][key], f'{name} {width} header geometry changed'
        hero, start = after['home']['hero'], after['home']['start']
        assert hero['y'] + hero['h'] + 2 < start['y']
        assert after['home']['album']['y'] + after['home']['album']['h'] < after['size']['height']
        assert len(before['settlements']) == len(after['settlements']) == (2 if width == 390 else 1)
        records.append({'platform': platform, 'size': after['size'],
                        'before': f'before/{platform}-{width}.json', 'after': f'after/{platform}-{width}.json',
                        'headerEqual': True, 'gapBelowHero': round(start['y']-hero['y']-hero['h'], 2),
                        'actualFailureCharges': [s['charge'] for s in after['settlements']],
                        'balancesAfterEachFailure': [s['balance'] for s in after['settlements']]})
    for screen, caption in screen_names.items():
        label_font = ImageFont.truetype(sys.argv[1] if len(sys.argv) > 1 else 'C:/Windows/Fonts/msyh.ttc', 17)
        paths = [qa / phase / f'{platform}-{screen}-390.png' for phase in ('before', 'after')]
        with Image.open(paths[0]) as old, Image.open(paths[1]) as new:
            assert old.size == new.size == (390, 844)
            canvas = Image.new('RGB', (792, 882), '#ffffff')
            draw = ImageDraw.Draw(canvas)
            draw.text((8, 6), f'修改前 · {name} · {caption}', font=label_font, fill='#263b34')
            draw.text((410, 6), f'修改后 · {name} · {caption}', font=label_font, fill='#263b34')
            canvas.paste(old, (0, 38))
            canvas.paste(new, (402, 38))
            target = qa / f'comparison-{platform}-{screen}-390.png'
            canvas.save(target, optimize=True)
            comparisons.append({'file': target.name, 'sha256': digest(target), 'inputs': [p.relative_to(qa).as_posix() for p in paths]})

result = {'status': 'passed', 'platforms': list(platforms), 'physicalPhone': 'awaiting product acceptance',
          'fixture': '前五关通关及动物收藏的隔离本地存档，最近捕获第005关黑熊。第006关无任何预设会话、进度或结算。两版使用相同夹具。',
          'scenario': '正式玩法第006关 · 浣熊。依次触摸第3、3、3、4、2、1、1列；满槽后在救援弹窗点放弃挑战，再观察最终失败弹窗与实际结算。',
          'device': 'Windows Chrome touch emulation. Web uses actual locally served production build; WeChat uses real compiled game.js rendered by an offline Canvas host with emulated wx APIs.',
          'rawScreenshots': 36, 'cases': records, 'sideBySide': comparisons}
(qa / 'index.json').write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(f'{len(records)} before/after viewport comparisons, 36 authenticated screenshots, {len(comparisons)} contact sheets.')
