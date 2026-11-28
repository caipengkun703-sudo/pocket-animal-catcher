"""Extract the art-only ZIP into a new directory and actually run its tools."""
import hashlib, json, pathlib, subprocess, tempfile, zipfile
root=pathlib.Path(__file__).resolve().parent.parent
archive=root.parent/'animal-catcher-animal-library-v1-stage1.zip'
check=pathlib.Path(tempfile.mkdtemp(prefix='animal-library-stage1-check-',dir=root.parent))
with zipfile.ZipFile(archive) as z:
    for name in z.namelist():
        assert (check/name).resolve().is_relative_to(check.resolve())
    z.extractall(check)
commands=[['python','-X','utf8','art-tools/run_quality_tests.py'],
          ['python','-X','utf8','art-tools/validate_library.py'],
          ['node','art-tools/verify_preview_static.mjs'],
          ['python','-X','utf8','art-tools/verify_browser_records.py']]
checks=[]
for command in commands:
    p=subprocess.run(command,cwd=check,capture_output=True,text=True,encoding='utf8',errors='replace')
    checks.append({'command':command,'exitCode':p.returncode,'stdout':p.stdout,'stderr':p.stderr})
report={'scope':'Art-only extracted payload before embedding this standalone report; no game source or node_modules present',
        'testedArchive':archive.name,'testedArchiveSha256':hashlib.sha256(archive.read_bytes()).hexdigest(),
        'extractionDirectory':str(check),'checks':checks,'passed':all(c['exitCode']==0 for c in checks)}
(root/'assets/animal-library/reports/standalone-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'passed':report['passed'],'checks':[{'command':c['command'],'exitCode':c['exitCode']} for c in checks]}))
raise SystemExit(0 if report['passed'] else 1)
