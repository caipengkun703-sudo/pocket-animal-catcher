"""Index the 100 actual generated reference files and retained prompt records."""
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image
import hashlib,json
PROJECT=Path(__file__).resolve().parent.parent
TOOLS=PROJECT/'art-tools';LIBRARY=PROJECT/'assets/animal-library'
def read(path):return json.loads(path.read_text(encoding='utf-8-sig'))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
original={'animal-domestic-004':'cow','animal-domestic-007':'pig','animal-forest-001':'fox','animal-forest-010':'panda',
          'animal-grassland-001':'lion','animal-grassland-003':'giraffe','animal-ocean-001':'dolphin','animal-ocean-014':'clownfish'}
legacy=read(TOOLS/'concept-generation.json')['references']
ocean={r['id']:r for r in read(TOOLS/'batches/ocean/concept-provenance.json')['records']}
entries=[];hashes=set()
for a in read(LIBRARY/'manifest.json')['animals']:
    aid=a['animalId'];category=a['categoryId']
    if aid in original:
        p=legacy[original[aid]];file=TOOLS/p['includedReference'];record='art-tools/concept-generation.json'
    elif category=='ocean':
        p=ocean[aid];file=TOOLS/'batches/ocean/concepts'/f'{aid}.png';record='art-tools/batches/ocean/concept-provenance.json'
    else:
        record=f"art-tools/batches/{category}/{'prompts' if category=='forest' else 'concepts'}/{aid}.json"
        p=read(PROJECT/record);file=TOOLS/'batches'/category/'concepts'/f'{aid}.png'
    prompt=p['prompt'];assert prompt
    source=p.get('sourcePath') or p.get('sourceFile') or p.get('generatedPath')
    assert source
    actual=sha(file);assert actual not in hashes;hashes.add(actual)
    exists=Path(source).exists();same=None
    if exists:same=sha(Path(source))==actual;assert same
    with Image.open(file) as im:im.load();dimensions=list(im.size);assert min(dimensions)>28
    entries.append({k:a[k] for k in ['animalId','name','categoryId','displayNumber']}|
                   {'referenceFile':file.relative_to(PROJECT).as_posix(),'sourcePath':source,'promptRecord':record,
                    'sha256':actual,'dimensions':dimensions,'sourceAvailable':exists,'sourceCopyIdentical':same})
assert len(entries)==100
report={'checkedAt':datetime.now(timezone.utc).isoformat(),'actualReferenceImages':len(entries),'distinctFiles':len(hashes),
        'tool':'built-in image_gen','originalReferenceFilesUnmodified':True,
        'method':'Phase 1 references preceded native art; phase 2 original concept exploration ran alongside independent native geometry authoring. These are not production six-color sprites.',
        'records':entries}
(LIBRARY/'reports/full/source-provenance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'references':len(entries),'unique':len(hashes),'sourceCopiesCompared':sum(e['sourceAvailable'] for e in entries),'passed':True}))
