"""Verify actual forest concept provenance and all 69 independently drawn sprites."""
from pathlib import Path
import sys,json,hashlib
from datetime import datetime,timezone
from PIL import Image

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
sys.path.insert(0,str(ROOT/'art-tools'))
from draw_forest_batch import ANIMALS,draw

def sha(data):return hashlib.sha256(data).hexdigest()
report={'checkedAt':datetime.now(timezone.utc).isoformat(),'batch':'forest','tool':'image_gen','conceptsAreProductionAssets':False,'concepts':[],'native':[]}
assert len(ANIMALS)==23
assert len(list((HERE/'concepts').glob('*.png')))==23
assert len(list((HERE/'prompts').glob('*.json')))==23
native_hashes={};alpha_hashes={}
for aid,animal in ANIMALS.items():
    record=json.loads((HERE/'prompts'/f'{aid}.json').read_text(encoding='utf-8'))
    assert record['animalId']==aid and record['tool']=='image_gen'
    assert record['prompt'].strip() and record['output_hint'].strip()
    concept=HERE/'concepts'/f'{aid}.png';source=Path(record['sourcePath'])
    content=concept.read_bytes();source_available=source.is_file()
    if source_available:
        assert sha(content)==sha(source.read_bytes())
        if 'generatedSha256' not in record:
            record['generatedSha256']=sha(content)
            (HERE/'prompts'/f'{aid}.json').write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
    # A portable copy retains the audited fingerprint, never assumes that the
    # producing computer's absolute image-generator directory also exists.
    assert record.get('generatedSha256')==sha(content)
    with Image.open(concept) as image:image.verify()
    with Image.open(concept) as image:
        image.load();assert image.format=='PNG' and image.width>0 and image.height>0
        report['concepts'].append({'animalId':aid,'name':animal['name'],'file':str(concept.relative_to(HERE)).replace('\\','/'),'width':image.width,'height':image.height,'sha256':sha(content),'sourceFileAvailable':source_available,'sourceCopyIdentical':True if source_available else None,'storedGenerationFingerprintMatches':True,'promptRecord':f'prompts/{aid}.json'})
    for size,label in [(22,'small'),(26,'medium'),(28,'large')]:
        file=HERE/'native'/aid/f'{label}.png'
        with Image.open(file) as saved:
            saved.load();expected=draw(aid,size);assert saved.mode=='RGBA' and saved.tobytes()==expected.tobytes()
            assert expected.tobytes()==draw(aid,size).tobytes()
            full=sha(saved.tobytes());alpha=sha(saved.getchannel('A').tobytes())
            assert (size,full) not in native_hashes
            assert (size,alpha) not in alpha_hashes
            native_hashes[size,full]=aid;alpha_hashes[size,alpha]=aid
            report['native'].append({'animalId':aid,'variant':label,'nativeGrid':size,'deterministic':True,'savedMatchesDrawing':True,'duplicatePixelImage':False,'duplicateSilhouette':False,'sha256':sha(file.read_bytes())})
native=json.loads((HERE/'native-report.json').read_text(encoding='utf-8'))
assert native['passed'] is True and len(native['animals'])==23
report['summary']={'conceptPngFiles':23,'promptRecords':23,'nativePngFiles':69,'sourceCopiesIdentical':sum(x['sourceCopyIdentical'] is True for x in report['concepts']),'storedGenerationFingerprintsMatched':23,'nativeReproducible':69,'duplicateNativeImages':0,'duplicateSilhouettesWithinSameSize':0,'passed':True}
report['limitations']=['Concepts are original generated exploration and retain extra color shades; they are not strict six-color final sprites.','Native sprites were authored independently using semantic integer anatomy regions and native grid composition, not direct quantization of the generated references.','Visual review was performed by the producing agent, not a third party or final planner art acceptance.','No browser editor import or playable-level verification is claimed by this batch tool.']
(HERE/'concept-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report['summary']))
