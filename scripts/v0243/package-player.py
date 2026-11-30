"""Bundle the audited static files under their deployment path, with deterministic ZIP metadata."""
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[2]
reports = root / "docs/v0243"
audit = json.loads((reports / "player-resources.json").read_text("utf-8"))
target = reports / "distribution/animal-catcher-v0243-player.zip"
target.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(target, "w") as archive:
    for row in audit["files"]:
        payload = (root / "player-dist" / row["name"]).read_bytes()
        if hashlib.sha256(payload).hexdigest() != row["sha256"]:
            raise ValueError(row["name"])
        item = ZipInfo("play/" + row["name"], (2026, 1, 1, 0, 0, 0))
        item.external_attr = 0o100644 << 16
        archive.writestr(item, payload, ZIP_DEFLATED)
with ZipFile(target) as archive:
    if archive.testzip() or len(archive.infolist()) != audit["totalFiles"]:
        raise ValueError("Incomplete player ZIP")
    for row in audit["files"]:
        if hashlib.sha256(archive.read("play/" + row["name"])).hexdigest() != row["sha256"]:
            raise ValueError(row["name"])
print(json.dumps({"file":target.name,"files":audit["totalFiles"],"bytes":target.stat().st_size,
                  "sha256":hashlib.sha256(target.read_bytes()).hexdigest(),"verified":True}))
