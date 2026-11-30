"""Package the first art review only, from the tested worktree and player build."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parents[2]
out = Path(sys.argv[1]).resolve()
docs = root / "docs/cartoon-gallery"
qa = json.loads((docs / "browser.json").read_text(encoding="utf-8"))
if not qa.get("accepted"):
    raise SystemExit("Complete browser acceptance before packaging.")
out.parent.mkdir(parents=True, exist_ok=True)
base = "4194c9a"
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=7) as z:
    for folder, prefix in [(root / "assets/cartoon-gallery", "art"), (root / "gallery-dist", "player")]:
        for path in sorted(folder.rglob("*")):
            if path.is_file():
                z.write(path, prefix + "/" + path.relative_to(folder).as_posix())
    for name in ("tests.log", "project-build.log", "gallery-build.log", "player-build.log", "protected.log", "quality.json",
                 "browser.json", "replay.json", "mobile-album.png", "mobile-detail.png", "first-capture.png", "silhouettes.png"):
        z.write(docs / name, "acceptance/" + name)
    z.write(docs / "README.md", "README.md")
    z.write(root / "scripts/v0242/serve-player.mjs", "tools/serve-player.mjs")
    z.writestr("START-GAME.cmd", '@echo off\r\ncd /d "%~dp0"\r\nnode tools/serve-player.mjs 8252 player\r\npause\r\n')
    excluded = [":(exclude)assets/cartoon-gallery/**", ":(exclude)docs/cartoon-gallery/**"]
    patch = subprocess.check_output(["git", "diff", base, "HEAD", "--", ".", *excluded], cwd=root)
    z.writestr("integration/source.patch", patch)
    z.writestr("integration/git.txt", subprocess.check_output(["git","log","-1","--format=commit %H%nparent %P%nsubject %s"],cwd=root))
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None
    assert len([n for n in z.namelist() if n.startswith("art/") and n.endswith(".webp")]) == 16
    assert len([n for n in z.namelist() if n.startswith("player/content/levels/") and n.endswith(".json")]) == 100
    assert sum(n.startswith("player/") and n.endswith(".webp") for n in z.namelist()) == 16
    assert len(z.read("integration/source.patch")) > 1000
print(out, out.stat().st_size, hashlib.sha256(out.read_bytes()).hexdigest())
