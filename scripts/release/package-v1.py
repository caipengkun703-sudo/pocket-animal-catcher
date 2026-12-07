"""Archive the frozen V1.0.0 source, portable history and verified WeChat build."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs/v100-release"
DIST = ROOT / "wechat-minigame/dist"
TAG = "v1.0.0"
RC = "v1.0.0-rc.1"
ARCHIVE = "pocket-animal-catcher-v1.0.0-release.zip"
PLAYER = "pocket-animal-catcher-v1.0.0-wechat-production.zip"


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read(name):
    return json.loads((DOCS / name).read_bytes())


def package(destination):
    destination.mkdir(parents=True, exist_ok=True)
    targets = [PLAYER, ARCHIVE, ARCHIVE + ".sha256"]
    if any((destination / target).exists() for target in targets):
        raise FileExistsError("Use an empty destination for new release files.")
    head = git("rev-parse", "HEAD").decode().strip()
    assert git("rev-parse", TAG + "^{}").decode().strip() == head
    assert not git("status", "--porcelain").strip()
    files = read("production-sha256.json")
    comparison = read("release-comparison.json")
    assert git("rev-parse", RC + "^{}").decode().strip() == comparison["acceptedRC"]
    assert files == {p.relative_to(DIST).as_posix(): sha(p) for p in DIST.rglob("*") if p.is_file()}
    assert len(files) == 283 and comparison["changedFiles"] == ["project.config.json"]
    assert read("regression/levels/final-levels.json")["proofs"] == 125
    tests = read("tests/release-results.json")
    assert [s["summary"]["pass"] for s in tests["suites"]] == [1206, 175]
    for suite in tests["suites"]:
        assert sha(DOCS / "tests" / suite["log"]) == suite["sha256"]
    ads = read("ads/interaction.json")
    assert ads["passed"] and ads["binary"]["sha256"] == files["game.js"]
    for movie in ads["movies"]:
        assert sha(DOCS / "ads" / (movie["name"] + ".mp4")) == movie["sha256"]

    with tempfile.TemporaryDirectory(dir=destination, prefix="v100-archive-") as tmp:
        output = Path(tmp)
        player = output / PLAYER
        with zipfile.ZipFile(player, "w", zipfile.ZIP_DEFLATED, compresslevel=4) as z:
            for name in files:
                z.write(DIST / name, name)
        with zipfile.ZipFile(player) as z:
            assert z.testzip() is None and set(z.namelist()) == set(files)
        history = output / "source-history.bundle"
        git("bundle", "create", str(history), "HEAD", "refs/heads/release/v1.0.0",
            "refs/tags/" + TAG, "refs/tags/" + RC)
        git("bundle", "verify", str(history))
        manifest = {
            "version": "1.0.0", "tag": TAG, "commit": head, "baselineTag": RC,
            "baseline": comparison["acceptedRC"], "uploadDirectory": "wechat-minigame/dist",
            "productionZipSha256": sha(player), "historyBundleSha256": sha(history),
            "uploadFilesSha256": "docs/v100-release/production-sha256.json",
        }
        archive = output / ARCHIVE
        git("archive", "--format=zip", "-3", "--output=" + str(archive), head)
        with zipfile.ZipFile(archive, "a", zipfile.ZIP_DEFLATED, compresslevel=4) as z:
            for name in files:
                z.write(DIST / name, "wechat-minigame/dist/" + name)
            for path in (player, history):
                z.write(path, "release/" + path.name, compress_type=zipfile.ZIP_STORED)
            z.writestr("release/manifest.json", json.dumps(manifest, indent=2) + "\n")
            z.writestr("release/git-history.txt", git("log", "--date=iso-strict", "--format=%H %ad %s"))
            z.writestr("release/changed-files.txt", git("-c", "core.quotepath=false", "diff", "--name-status", RC, head))
        with zipfile.ZipFile(archive) as z:
            names = z.namelist()
            assert len(names) == len(set(names)) and z.testzip() is None
            assert not any(Path(n).name in {"appid.local.txt", "project.private.config.json", "ad-units.local.json"} for n in names)
            for name, digest in files.items():
                assert hashlib.sha256(z.read("wechat-minigame/dist/" + name)).hexdigest() == digest
        checksum = sha(archive)
        (output / targets[2]).write_text(checksum + "  " + ARCHIVE + "\n", encoding="ascii")
        for target in targets:
            (output / target).rename(destination / target)
        print(ARCHIVE, (destination / ARCHIVE).stat().st_size, checksum)
        print(PLAYER, manifest["productionZipSha256"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    package(parser.parse_args().destination.resolve())
