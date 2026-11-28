"""Actually extract and run the standalone full-library checks without game code."""
from pathlib import Path
import json,hashlib,subprocess,tempfile,zipfile
ROOT=Path(__file__).resolve().parent.parent
archive=ROOT.parent/'animal-catcher-animal-library-v1.zip'
target=Path(tempfile.mkdtemp(prefix='animal-library-v1-check-',dir=ROOT.parent))
with zipfile.ZipFile(archive) as z:
    for name in z.namelist():assert (target/name).resolve().is_relative_to(target.resolve())
    payload_hashes={name:hashlib.sha256(z.read(name)).hexdigest() for name in z.namelist()
                    if name not in ('assets/animal-library/SHA256SUMS.txt','assets/animal-library/reports/full/delivery-file-list.csv')}
    z.extractall(target)
assert not (target/'node_modules').exists() and not (target/'packages/core').exists()
commands=[['python','-X','utf8','art-tools/run_quality_tests.py'],
          ['python','-X','utf8','art-tools/validate_library.py'],
          ['node','art-tools/verify_preview_static.mjs'],
          ['python','-X','utf8','art-tools/verify_browser_records.py'],
          ['python','-X','utf8','art-tools/verify_batch_browser_records.py']]
results=[]
for command in commands:
    p=subprocess.run(command,cwd=target,capture_output=True,text=True,encoding='utf8',errors='replace')
    results.append({'command':command,'exitCode':p.returncode,'stdout':p.stdout,'stderr':p.stderr})
    print(json.dumps({'command':command,'exitCode':p.returncode}),flush=True)
report={'archive':archive.name,'testedArchiveSha256':hashlib.sha256(archive.read_bytes()).hexdigest(),
        'extractionDirectory':str(target),'scope':'Extracted art-only payload, no original game dependencies',
        'passed':all(r['exitCode']==0 for r in results),'checks':results,'testedPayloadSha256':payload_hashes,
        'packagingNote':'Final packaging may add this result and Git evidence; every previously tested member is compared byte-for-byte by package_full_library.py.'}
(ROOT/'assets/animal-library/reports/full/standalone-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'passed':report['passed'],'commands':len(results)}))
raise SystemExit(0 if report['passed'] else 1)
