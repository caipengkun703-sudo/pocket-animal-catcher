"""Read-only audit of twelve actual batch browser imports and preview records.

Does not automate a browser or manufacture/modify the original observations.
The twelve-case scope is explicit; it never implies that all 100 animals were
imported through browser controls.
"""
from pathlib import Path
from collections import Counter
from datetime import datetime, timezone
import argparse
import json
import re
import sys
from PIL import Image, __version__ as pillow_version
from verify_browser_records import reconstructed, read_json, digest, check

SCOPE={'animal-domestic-002','animal-forest-020','animal-grassland-002','animal-ocean-009'}
SIZES={'small':22,'medium':26,'large':28}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--library',type=Path,default=Path(__file__).resolve().parent.parent/'assets'/'animal-library')
    library=parser.parse_args().library.resolve()
    evidence=library/'reports'/'browser-batches'
    outputs={'verification.json','report.md'}
    snapshots=lambda:{f.name:digest(f) for f in sorted(evidence.iterdir()) if f.is_file() and f.name not in outputs}
    before=snapshots()
    records=read_json(evidence/'import-records.json')
    refresh=read_json(evidence/'refresh-record.json')
    preview=read_json(evidence/'preview-records.json')
    manifest=read_json(library/'manifest.json')
    animals={a['animalId']:a for a in manifest['animals']}
    metadata={a['animalId']:read_json(library/a['files']['metadata']) for a in manifest['animals'] if a['status']=='ready'}
    globals_={};errors=[];rows=[];ids=[]
    def global_check(name,condition,error):
        globals_[name]=bool(condition)
        if not condition:errors.append(error)
    expected={(a,v) for a in SCOPE for v in SIZES}
    observed=[(r.get('animalId'),r.get('variant')) for r in records]
    global_check('exactFourAnimalsTwelveVariants',len(records)==12 and len(set(observed))==12 and set(observed)==expected,'Unexpected import coverage; expected precisely four named animals × S/M/L')
    global_check('explicitActualBrowserImportFlags',all(r.get('actualBrowser') is True for r in records),'Import records lack actualBrowser=true')
    for record in records:
        row={'animalId':record.get('animalId'),'variant':record.get('variant'),'status':'failed'}
        try:
            a=animals[row['animalId']];variant=row['variant'];row['name']=a['name']
            check((a['animalId'],variant) in expected,'Import is outside the explicit twelve-case scope')
            check(record['source']==a['files'][variant],'Source path differs from manifest')
            source_file=(library/record['source']).resolve()
            check(source_file.is_relative_to(library),'Source path escapes asset library')
            with Image.open(source_file) as im:im.load();source=im.convert('RGBA')
            check(source.size==(SIZES[variant],SIZES[variant]),'PNG native dimensions are invalid')
            check(set(source.getchannel('A').tobytes())=={0,255},'PNG has missing transparent background or partial opacity')
            imported=record['imported'];generated=record['generated']
            row['imported']=reconstructed(imported,source,'browser imported JSON')
            row['generated']=reconstructed(generated,source,'browser generated JSON')
            check(imported['id']==generated['id'],'Queue generation changed draft identity')
            check(imported['queue']==[[],[],[],[]],'Image application did not start with empty queue')
            ids.append(imported['id'])
            capacity=[0]*6;balls=[]
            queue=generated['queue']
            check(len(queue)==4 and all(isinstance(col,list) for col in queue),'Queue does not have four columns')
            for col in queue:
                for ball in col:
                    check(type(ball['id']) is int and ball['id']>0,'Invalid ball ID')
                    check(type(ball['c']) is int and 0<=ball['c']<=5,'Invalid ball color')
                    check(type(ball['n']) is int and 1<=ball['n']<=12,'Invalid ball capacity')
                    capacity[ball['c']]+=ball['n'];balls.append(ball)
            check(balls and len({b['id'] for b in balls})==len(balls),'Empty queue or duplicate ball IDs')
            check(capacity==row['generated']['colorPixels'],'Per-color ball capacity does not conserve pixel count')
            check(generated['rules']['slotCapacity']==5,'Five-slot rule changed')
            expected_paint=(a['animalId']=='animal-domestic-002' and variant=='small')
            check(record.get('paintUndoRedo') is expected_paint,'Painting coverage flag differs from actual declared scope')
            m=metadata[a['animalId']]['variants'][variant]
            check(row['imported']['effectivePixels']==m['effectivePixels'],'Browser pixel count differs from final metadata')
            row.update({'status':'passed','draftId':imported['id'],'order':imported['order'],'sourceSha256':digest(source_file),
                        'queueBalls':len(balls),'colorCapacity':capacity,'paintUndoRedoObserved':expected_paint,
                        'checks':{'nativeSize':True,'sourceTransparency':True,'sixExactColors':True,
                                  'importedEveryPixelEqualsSource':True,'generatedEveryPixelEqualsSource':True,
                                  'perColorCapacityConserved':True,'draftIdentityPreserved':True}})
        except (ValueError,KeyError,TypeError,OSError) as ex:row['error']=str(ex)
        rows.append(row)
        print(row['status'].upper(),row['animalId'],row['variant'],row.get('error',''))
    global_check('twelveUniqueDraftIds',len(ids)==12 and len(set(ids))==12,'Expected twelve independent draft IDs')
    global_check('onePaintingUndoRedoCase',sum(r.get('paintUndoRedo') is True for r in records)==1,'Painting/undo/redo scope must remain one case')
    global_check('refreshActuallyRecorded',refresh.get('actualBrowser') is True and refresh.get('sameAsLast') is True,'Refresh observation not confirmed')
    global_check('refreshDeepEqualLastTurtleLarge',bool(records) and records[-1].get('animalId')=='animal-ocean-009' and records[-1].get('variant')=='large' and refresh.get('level')==records[-1].get('generated'),'Refreshed full level differs from last turtle L draft')

    ready=[a for a in animals.values() if a['status']=='ready']
    category_counts=Counter(a['categoryId'] for a in animals.values())
    issue_ids=[animal_id for animal_id,m in metadata.items() if m.get('errors') or any(v.get('errors') for v in m.get('variants',{}).values())]
    global_check('manifest100AndFourCategoriesOf25',len(animals)==100 and len(ready)==100 and set(category_counts)=={'domestic','forest','grassland','ocean'} and all(v==25 for v in category_counts.values()),'Manifest no longer matches 100 animals/four categories of 25')
    global_check('previewActualBrowserFlag',preview.get('actualBrowser') is True,'Preview observations lack actualBrowser=true')
    labels={r['label']:r for r in preview['checks']}
    required_labels={'all 100 animals','domestic filter','forest filter','grassland filter','ocean filter','name search turtle','S · 22×22','M · 26×26','L · 28×28','issues filter zero'}
    global_check('tenDistinctPreviewScenarios',len(preview['checks'])==10 and set(labels)==required_labels,'Missing/duplicate preview scenario')
    preview_rows=[]
    for observation in preview['checks']:
        label=observation['label'];result={'label':label,'status':'failed'}
        try:
            check(observation['ready']==str(len(ready)) and observation['pending']==str(len(animals)-len(ready)),'Displayed production status differs from manifest')
            check(observation['totalPng']==str(len(ready)*5),'Displayed five-asset total differs from manifest')
            expected_count=100
            if label.endswith(' filter') and label.split()[0] in category_counts:expected_count=category_counts[label.split()[0]]
            if label in {'name search turtle','S · 22×22','M · 26×26','L · 28×28'}:expected_count=sum(a['name']=='海龟' for a in ready)
            if label=='issues filter zero':expected_count=len(issue_ids)
            check(observation['results']==f'{expected_count} / {len(animals)}','Displayed list count differs from metadata/filter condition')
            if label=='issues filter zero':check(expected_count==0,'Metadata contains issues despite reported zero filter result')
            detail=observation['detail'];match=re.search(r'animal-(?:domestic|forest|grassland|ocean)-\d{3}',detail)
            check(match is not None,'Preview detail has no animal ID')
            animal_id=match.group();a=animals[animal_id]
            variant='small' if label.startswith('S ·') else 'medium' if label.startswith('M ·') else 'large'
            if label in {'name search turtle','S · 22×22','M · 26×26','L · 28×28','issues filter zero'}:check(animal_id=='animal-ocean-009','Turtle search/size context changed unexpectedly')
            if label.endswith(' filter') and label.split()[0] in category_counts:check(a['categoryId']==label.split()[0],'Category filter displays an animal from another category')
            m=metadata[animal_id]['variants'][variant];size=m['width']
            check(a['name'] in detail and f"#{a['displayNumber']:03d}" in detail,'Preview name/display number differs from catalog')
            check(f'原生 {size} × {size} 像素' in detail,'Native size text differs from variant metadata')
            check(re.search(r'有效像素\s*'+str(m['effectivePixels'])+r'\s',detail),'Effective pixel number differs from metadata')
            check(re.search(r'有效颜色\s*6\s',detail),'Preview does not display six effective colors')
            check(re.search(r'最小 ΔE00\s*'+re.escape(f"{m['minDeltaE00']:.2f}")+r'\s',detail),'Displayed minimum color distance differs from metadata')
            colors=re.findall(r'(#[0-9a-fA-F]{6})\s+(\d+)\s+([\d.]+)%',detail)
            expected_palette={x['hex'].lower():x for x in m['palette']}
            check(len(colors)==6 and {x[0].lower() for x in colors}==set(expected_palette),'Displayed six-color palette differs from metadata')
            for color,count,percentage in colors:
                entry=expected_palette[color.lower()]
                check(int(count)==entry['count'],'Displayed color pixel count differs from metadata')
                check(abs(float(percentage)-entry['percentage'])<=.051,'Displayed rounded color share differs from metadata')
            images=observation['images'];check(len(images)==8 and all(i['loaded'] is True for i in images),'Not all preview/collection/vision images loaded')
            check(all((i['width'],i['height'])==(size,size) for i in images[:2]),'Native and enlarged images do not share selected source dimensions')
            check(all((i['width'],i['height'])==(28,28) for i in images[2:6]),'L-based grayscale/CVD preview dimensions differ')
            check(all((i['width'],i['height'])==(512,512) for i in images[6:]),'Collection/silhouette preview dimensions differ')
            result.update({'status':'passed','selectedAnimalId':animal_id,'variant':variant,'resultCount':expected_count,
                           'pixels':m['effectivePixels'],'minDeltaE00Shown':f"{m['minDeltaE00']:.2f}",'loadedImages':8})
        except (ValueError,KeyError,TypeError) as ex:result['error']=str(ex)
        preview_rows.append(result);print('PREVIEW',result['status'].upper(),label,result.get('error',''))
    source_turtle=library/animals['animal-ocean-009']['files']['large']
    download_file=evidence/preview['downloadedFile']
    global_check('downloadNameMatchesEvidence',preview['downloadedFile']=='download-turtle-large.png','Unexpected recorded download file')
    global_check('downloadBytesExactlyEqualTurtleLarge',download_file.read_bytes()==source_turtle.read_bytes(),'Actual downloaded PNG differs byte-for-byte from turtle L source')
    screenshot_records=[]
    for file in sorted(evidence.glob('*.jpg')):
        with Image.open(file) as im:im.verify()
        screenshot_records.append({'file':file.name,'sha256':digest(file)})
    global_check('sourceEvidenceUnmodified',before==snapshots(),'Original browser evidence changed during auditing')
    failed=sum(r['status']!='passed' for r in rows)+sum(r['status']!='passed' for r in preview_rows)+len(errors)
    report={'format':'animal-library-batch-browser-record-audit','version':1,'executedAt':datetime.now(timezone.utc).isoformat(),
            'status':'passed' if not failed else 'failed','pythonVersion':sys.version.split()[0],'pillowVersion':pillow_version,
            'method':'Independent read-only audit of actual CUA browser observations; Pillow source decode, per-cell reconstruction and metadata comparison. This script does not itself operate a browser.',
            'scope':{'importAnimals':sorted(SCOPE),'importCases':12,'paintingUndoRedoCases':1,'paintingCase':'animal-domestic-002/small','refreshCases':1,'refreshCase':'animal-ocean-009/large','previewScenarios':10,'browserCoverageIsNotAll100Animals':True},
            'importPassed':sum(r['status']=='passed' for r in rows),'previewPassed':sum(r['status']=='passed' for r in preview_rows),
            'globalChecks':globals_,'globalErrors':errors,'imports':rows,'preview':preview_rows,
            'download':{'file':download_file.name,'sha256':digest(download_file),'sourceSha256':digest(source_turtle)},
            'screenshots':screenshot_records,'sourceEvidenceHashes':before,
            'limitations':['This batch imports four named animals at S/M/L, not all 100 animals. The separate algorithm audit covers other PNGs.',
                           'Drawing/undo/redo is observed only for small cat. False flags for the other eleven cases mean not performed, not a failed or passed drawing test.',
                           'Refresh recovery is observed only for the final large turtle draft.',
                           'The 100-animal preview counts and category filters are UI catalog checks, not 100 distinct image import operations.',
                           'Exact pixels and capacity conservation do not prove a solvable level; no level publication is claimed.']}
    (evidence/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    lines=['# 第二阶段实际浏览器证据复核','',f"结果：**{report['status'].upper()}**。导入记录 {report['importPassed']}/12，预览场景 {report['previewPassed']}/10，全局检查 {sum(globals_.values())}/{len(globals_)} 通过。",'',
           '覆盖范围严格限定为小猫、猫头鹰、非洲象、海龟各 S/M/L，共 12 次实际浏览器导入。画笔、撤销和重做只在小猫 S 执行；刷新恢复只在海龟 L 执行。其余 11 个绘制标记为 false，表示未执行，不记为已通过的绘制测试。','',
           '本脚本读取真实 CUA 操作存档，解码源 PNG 并与浏览器导入及生成队列后 JSON 逐格对比。它不重新操作浏览器，也不把目录显示 100 种扩张为 100 种逐一浏览器导入。','',
           '| 动物 | 规格 | 像素 | 捕捉球 | 像素/六色/容量 | 绘制撤销重做 |','| --- | --- | ---: | ---: | --- | --- |']
    for r in rows:lines.append(f"| {r.get('name',r['animalId'])} | {r['variant']} | {r.get('imported',{}).get('effectivePixels','—')} | {r.get('queueBalls','—')} | {r['status'].upper()} | {'实际执行' if r.get('paintUndoRedoObserved') else '未执行'} |")
    lines+=['','预览页检查：','']+[f"- {r['label']}: {r['status'].upper()}" for r in preview_rows]
    lines+=['','数据及证据检查：','']+[f"- {name}: {'PASS' if value else 'FAIL'}" for name,value in globals_.items()]
    lines+=['','预览记录中的有效像素、六色 HEX、逐色像素数和占比、最小色差、原生尺寸、图鉴及剪影尺寸均与对应元数据比较；四分类各 25 种、搜索结果 1 项、不合格筛选 0 项与最终目录一致。',
            '',f"实际浏览器下载的海龟 L PNG SHA-256：`{digest(download_file)}`。与源文件字节完全一致。",'',
            '原始 JSON、AX 文本、截图及下载文件保持不变，复核前后 SHA-256 一致，详见 verification.json。12 个草稿 ID 独立；刷新后的整个海龟 L 关卡对象与最后生成记录做深比较。队列排列不与其他编号的算法样例强行比较，只校验逐色容量守恒。','',
            '素材导入正确和容量守恒不代表已证明关卡可解。本轮没有发布正式关卡。','']
    for r in rows+preview_rows:
        if 'error' in r:lines.append(f"- FAIL {r.get('animalId',r.get('label'))} {r.get('variant','')}: {r['error']}")
    for error in errors:lines.append('- FAIL '+error)
    (evidence/'report.md').write_text('\n'.join(lines),encoding='utf-8')
    print(f"RESULT {report['status']}: imports {report['importPassed']}/12, preview {report['previewPassed']}/10, global {sum(globals_.values())}/{len(globals_)}")
    return 1 if failed else 0

if __name__=='__main__':raise SystemExit(main())
