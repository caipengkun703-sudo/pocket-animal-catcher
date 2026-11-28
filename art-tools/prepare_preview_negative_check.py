"""Make an isolated intentionally broken copy for actual browser QA."""
from pathlib import Path
import json,shutil,tempfile
from validate_library import validate,write_report,default_database
PROJECT=Path(__file__).resolve().parent.parent
ROOT=PROJECT/'assets/animal-library'
target=Path(tempfile.mkdtemp(prefix='animal-art-negative-preview-',dir=PROJECT.parent))
for name in ['manifest.json','manifest-data.js','animal-library-preview.html','preview.js','preview.css']:
    shutil.copy2(ROOT/name,target/name)
for category in ['domestic','forest','grassland','ocean']:shutil.copytree(ROOT/category,target/category)
damaged=target/'domestic/animal-domestic-002/small.png'
damaged.write_bytes(b'Intentionally corrupt temporary PNG for negative preview validation. Original art is untouched.')
result=validate(target,default_database());write_report(result,target)
assert not result['summary']['passed']
failed=[a for a in result['animals'] if not a['passed']]
assert [a['animalId'] for a in failed]==['animal-domestic-002']
record={'temporaryRoot':str(target),'damagedCopy':'domestic/animal-domestic-002/small.png',
        'expectedFailedAnimal':'animal-domestic-002','qualitySummary':result['summary'],'scope':'Intentional corruption in a separate copy; original library unchanged'}
(ROOT/'reports/full/negative-preview-fixture.json').write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(record))
